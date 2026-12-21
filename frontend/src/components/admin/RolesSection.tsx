import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { createRole, deleteRole, listPermissions, listRoles, updateRole } from '../../api/admin';
import { errorMessage } from '../../api/errors';
import type { PermissionInfo, RoleInfo } from '../../types/admin';
import { Notice } from '../ui/Notice';
import { toast } from '../ui/toastBus';
import { ConfirmDialog, LoadError, Pill, SectionHeader, Sheet, TextAction } from './adminUi';
import { loadErrorText } from './adminFormat';

const GROUPS = [
  { key: 'USER', title: 'Tính năng của trang', hint: 'Những việc một tài khoản làm được với trận và dữ liệu của chính mình.' },
  { key: 'ADMIN', title: 'Trang quản trị', hint: 'Bật một quyền ở đây thì vai trò vào được trang quản trị và thấy mục tương ứng.' },
];

/** The role being edited; code is null for one not saved yet. */
interface Draft {
  code: string | null;
  name: string;
  description: string;
  permissions: Set<string>;
}

const draftOf = (r: RoleInfo): Draft => ({
  code: r.code,
  name: r.name,
  description: r.description ?? '',
  permissions: new Set(r.permissions),
});

const sameDraft = (a: Draft, b: Draft) =>
  a.name.trim() === b.name.trim() &&
  a.description.trim() === b.description.trim() &&
  a.permissions.size === b.permissions.size &&
  [...a.permissions].every((p) => b.permissions.has(p));

/**
 * /admin/roles: the roles and a switch per permission. Turning a permission on turns on what it needs
 * (publishing needs seeing the matches); turning one off turns off what depends on it. Changes apply
 * to everyone holding the role on their next click.
 */
export const RolesSection: React.FC = () => {
  const [roles, setRoles] = useState<RoleInfo[]>([]);
  const [catalog, setCatalog] = useState<PermissionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  /** Leaving unsaved changes for another role (null = a new role) waits for a confirmation. */
  const [leaveTo, setLeaveTo] = useState<{ target: RoleInfo | null } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = async (select?: string) => {
    try {
      const [r, c] = await Promise.all([listRoles(), listPermissions()]);
      setRoles(r);
      setCatalog(c);
      setLoadError(null);
      const pick = r.find((x) => x.code === select) ?? r.find((x) => x.code === draft?.code) ?? r[0];
      if (pick) setDraft(draftOf(pick));
    } catch (err) {
      setLoadError(loadErrorText(err, 'danh sách vai trò'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const byCode = useMemo(() => new Map(catalog.map((p) => [p.code, p])), [catalog]);
  const saved = draft?.code ? roles.find((r) => r.code === draft.code) ?? null : null;
  const locked = Boolean(saved && !saved.editable);
  // A new role counts as changed once something is filled in or switched on.
  const dirty = draft
    ? saved
      ? !sameDraft(draft, draftOf(saved))
      : Boolean(draft.name.trim() || draft.description.trim() || draft.permissions.size)
    : false;

  const open = (target: RoleInfo | null) => {
    if (dirty && !locked) return setLeaveTo({ target });
    setDraft(target ? draftOf(target) : { code: null, name: '', description: '', permissions: new Set() });
  };

  /** On: the permission and everything it needs. Off: the permission and everything that needs it. */
  const toggle = (code: string, on: boolean) => {
    if (!draft) return;
    const next = new Set(draft.permissions);
    if (on) {
      for (let p: PermissionInfo | undefined = byCode.get(code); p; p = p.requires ? byCode.get(p.requires) : undefined) next.add(p.code);
    } else {
      const drop = (c: string) => {
        next.delete(c);
        catalog.filter((p) => p.requires === c && next.has(p.code)).forEach((p) => drop(p.code));
      };
      drop(code);
    }
    setDraft({ ...draft, permissions: next });
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) return toast.error('Vai trò cần có tên.');
    setSaving(true);
    const input = { name: draft.name.trim(), description: draft.description.trim() || undefined, permissions: [...draft.permissions] };
    try {
      const result = draft.code ? await updateRole(draft.code, input) : await createRole(input);
      toast.success(draft.code ? `Đã lưu quyền của ${result.name}.` : `Đã tạo vai trò ${result.name}.`);
      await load(result.code);
    } catch (err) {
      toast.error(errorMessage(err, 'Không lưu được vai trò.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!saved) return;
    setSaving(true);
    try {
      await deleteRole(saved.code);
      toast.success(`Đã xóa vai trò ${saved.name}.`);
      setConfirmDelete(false);
      setDraft(null);
      await load(roles.find((r) => r.code !== saved.code)?.code);
    } catch (err) {
      toast.error(errorMessage(err, 'Không xóa được vai trò.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Vai trò và quyền"
        description="Mỗi tài khoản mang một vai trò. Bật tắt quyền của vai trò thì mọi người mang nó đổi theo ngay ở thao tác kế tiếp."
        actions={
          <button
            type="button"
            onClick={() => open(null)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md bg-pitch text-white text-sm font-medium hover:bg-pitch-deep"
          >
            <Plus className="w-4 h-4" aria-hidden />
            Tạo vai trò
          </button>
        }
      />

      {loadError && <LoadError message={loadError} onRetry={() => load()} />}

      {loading ? (
        <div className="h-72 rounded-lg bg-ink/[0.05] animate-pulse" aria-busy="true" />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] items-start">
          <Sheet className="overflow-hidden lg:sticky lg:top-6">
            <ul aria-label="Các vai trò">
              {roles.map((r) => {
                const active = draft?.code === r.code;
                return (
                  <li key={r.code} className="border-b border-ink/5 last:border-0">
                    <button
                      type="button"
                      onClick={() => !active && open(r)}
                      aria-current={active ? 'true' : undefined}
                      className={`relative w-full text-left px-4 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pitch/40 ${
                        active ? 'bg-pitch-soft/60 before:absolute before:left-0 before:inset-y-2 before:w-[3px] before:rounded-r before:bg-pitch' : 'hover:bg-ground/60'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="font-medium text-ink truncate">{r.name}</span>
                        {!r.editable && <Lock className="w-3.5 h-3.5 text-ink/45 shrink-0" aria-label="Không sửa được" />}
                      </span>
                      <span className="block text-xs text-ink/60 tabular-nums">
                        {r.userCount} tài khoản · {r.editable ? `${r.permissions.length} quyền` : 'mọi quyền'}
                      </span>
                    </button>
                  </li>
                );
              })}
              {draft && !draft.code && (
                <li className="relative px-4 py-3 bg-pitch-soft/60 before:absolute before:left-0 before:inset-y-2 before:w-[3px] before:rounded-r before:bg-pitch">
                  <span className="block font-medium text-ink truncate">{draft.name.trim() || 'Vai trò mới'}</span>
                  <span className="block text-xs text-ink/60">Chưa lưu</span>
                </li>
              )}
            </ul>
          </Sheet>

          {draft && (
            <Sheet>
              <div className="px-6 pt-5 pb-4 border-b border-ink/10 space-y-3">
                <div className="flex items-center gap-2">
                  {saved?.builtIn && <Pill tone="neutral">Có sẵn</Pill>}
                  {saved && <span className="text-xs text-ink/55">Mã {saved.code}</span>}
                </div>
                <label className="block">
                  <span className="block text-sm font-medium text-ink mb-1">Tên vai trò</span>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value.slice(0, 80) })}
                    disabled={locked}
                    placeholder="Ví dụ: Kiểm duyệt viên"
                    className="w-full max-w-md h-9 rounded-md border border-ink/15 bg-sheet px-3 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:border-pitch focus:ring-2 focus:ring-pitch/20 disabled:bg-ink/[0.04] disabled:text-ink/60"
                  />
                </label>
                <label className="block">
                  <span className="block text-sm font-medium text-ink mb-1">Mô tả</span>
                  <textarea
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value.slice(0, 300) })}
                    disabled={locked}
                    rows={2}
                    placeholder="Vai trò này dành cho ai, làm việc gì"
                    className="w-full rounded-md border border-ink/15 bg-sheet px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:border-pitch focus:ring-2 focus:ring-pitch/20 resize-none disabled:bg-ink/[0.04] disabled:text-ink/60"
                  />
                </label>
                {locked && (
                  <Notice tone="info">Quản trị viên luôn có mọi quyền và không sửa được, để hệ thống luôn còn người quản lý.</Notice>
                )}
              </div>

              {GROUPS.map((g) => {
                const items = catalog.filter((p) => p.group === g.key);
                const on = items.filter((p) => draft.permissions.has(p.code)).length;
                return (
                  <section key={g.key} className="px-6 py-4 border-b border-ink/10 last:border-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="text-sm font-semibold text-ink">{g.title}</h2>
                      <span className="text-xs text-ink/55 tabular-nums">
                        {on}/{items.length} đang bật
                      </span>
                    </div>
                    <p className="text-xs text-ink/60 mt-0.5 mb-2">{g.hint}</p>
                    <ul className="divide-y divide-ink/5">
                      {items.map((p) => {
                        const checked = draft.permissions.has(p.code);
                        const needs = p.requires ? byCode.get(p.requires)?.label : null;
                        return (
                          <li key={p.code}>
                            <label className={`flex items-start gap-4 py-2.5 ${locked ? '' : 'cursor-pointer'}`}>
                              <span className="flex-1 min-w-0">
                                <span className="block text-sm text-ink">{p.label}</span>
                                <span className="block text-xs text-ink/60">
                                  {p.description}
                                  {needs && <span className="text-ink/45">. Bật kèm: {needs}</span>}
                                </span>
                              </span>
                              <input
                                type="checkbox"
                                role="switch"
                                checked={checked}
                                disabled={locked}
                                onChange={(e) => toggle(p.code, e.target.checked)}
                                className="peer sr-only"
                              />
                              <span
                                aria-hidden
                                className="relative mt-0.5 shrink-0 w-9 h-5 rounded-full bg-ink/20 transition-colors peer-checked:bg-pitch peer-disabled:opacity-60 peer-focus-visible:ring-2 peer-focus-visible:ring-pitch/40 after:absolute after:left-0.5 after:top-0.5 after:w-4 after:h-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-4"
                              />
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}

              {!locked && (
                <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-ink/10 bg-ground/50 px-6 py-3 rounded-b-lg">
                  {saved && !saved.builtIn && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      disabled={saving || saved.userCount > 0}
                      title={saved.userCount > 0 ? `Còn ${saved.userCount} tài khoản mang vai trò này` : undefined}
                      className="mr-auto inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-sm font-medium text-ink/65 hover:text-loss hover:bg-loss/10 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink/65"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden />
                      Xóa vai trò
                    </button>
                  )}
                  {dirty && saved && (
                    <TextAction onClick={() => setDraft(draftOf(saved))} disabled={saving}>
                      Hoàn tác
                    </TextAction>
                  )}
                  {!saved && (
                    <TextAction onClick={() => setDraft(roles[0] ? draftOf(roles[0]) : null)} disabled={saving}>
                      Hủy
                    </TextAction>
                  )}
                  <TextAction primary busy={saving} disabled={!dirty} onClick={save}>
                    {saved ? 'Lưu thay đổi' : 'Tạo vai trò'}
                  </TextAction>
                </footer>
              )}
            </Sheet>
          )}
        </div>
      )}

      {leaveTo && (
        <ConfirmDialog
          title="Bỏ các thay đổi chưa lưu?"
          confirmLabel="Bỏ thay đổi"
          busyLabel="Đang chuyển…"
          danger
          busy={false}
          onConfirm={() => {
            const t = leaveTo.target;
            setLeaveTo(null);
            setDraft(t ? draftOf(t) : { code: null, name: '', description: '', permissions: new Set() });
          }}
          onCancel={() => setLeaveTo(null)}
        >
          Quyền bạn vừa bật tắt cho <strong className="text-ink">{draft?.name.trim() || 'vai trò mới'}</strong> chưa được lưu.
        </ConfirmDialog>
      )}

      {confirmDelete && saved && (
        <ConfirmDialog
          title="Xóa vai trò này?"
          confirmLabel="Xóa vai trò"
          busyLabel="Đang xóa…"
          danger
          busy={saving}
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        >
          <strong className="text-ink">{saved.name}</strong> sẽ bị xóa hẳn. Không tài khoản nào đang mang vai trò này.
        </ConfirmDialog>
      )}
    </div>
  );
};
