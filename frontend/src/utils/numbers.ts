const oneDecimal = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 89.6 -> "89,6": one decimal, with the Vietnamese decimal comma. */
export const decimal1 = (n: number) => oneDecimal.format(n);
