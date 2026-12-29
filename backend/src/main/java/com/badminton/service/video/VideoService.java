package com.badminton.service.video;

import com.badminton.common.security.Permission;
import com.badminton.service.match.MatchAccessService;
import com.badminton.common.dto.ErrorType;
import com.badminton.common.exception.ApiException;
import com.badminton.config.S3Properties;
import com.badminton.dto.video.VideoCompleteRequest;
import com.badminton.dto.video.VideoResponse;
import com.badminton.dto.video.VideoUploadUrlRequest;
import com.badminton.dto.video.VideoUploadUrlResponse;
import com.badminton.dto.video.YoutubeVideoRequest;
import com.badminton.entity.match.Match;
import com.badminton.entity.video.Video;
import com.badminton.repository.analysis.AiAnalysisRepository;
import com.badminton.repository.match.MatchRepository;
import com.badminton.repository.video.VideoRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.CompleteMultipartUploadRequest;
import software.amazon.awssdk.services.s3.model.CompletedPart;
import software.amazon.awssdk.services.s3.model.CreateMultipartUploadRequest;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectResponse;
import software.amazon.awssdk.services.s3.model.ListPartsRequest;
import software.amazon.awssdk.services.s3.model.NoSuchUploadException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.UploadPartRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.UploadPartPresignRequest;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
public class VideoService {

    private final MatchRepository matchRepository;
    private final VideoRepository videoRepository;
    private final AiAnalysisRepository aiAnalysisRepository;
    private final MatchAccessService matchAccess;
    private final S3Client s3Client;
    private final S3Presigner s3Presigner;
    private final S3Properties s3Properties;
    private final MediaJobPublisher mediaJobs;

    // Giới hạn dung lượng tối đa 2GB: một trận đầy đủ 720p nặng tới khoảng 1,1GB (NFR-VID-01)
    private static final long MAX_VIDEO_SIZE = 2L * 1024 * 1024 * 1024;

    // File lớn hơn một phần được gửi thành nhiều phần cùng lúc. S3 yêu cầu mỗi phần (trừ phần cuối) từ 5MB.
    static final long PART_SIZE = 16L * 1024 * 1024;
    // Phần cuối của file 2GB trên mạng chậm bắt đầu gửi rất muộn, nên link của phần sống lâu hơn link cả file.
    private static final Duration PART_LINK_TTL = Duration.ofHours(12);

    // Chỉ nhận MP4: định dạng mọi trình duyệt đều phát được trên trang Replay
    private static final List<String> ALLOWED_EXTENSIONS = Arrays.asList(".mp4");

    public VideoService(
            MatchRepository matchRepository,
            VideoRepository videoRepository,
            AiAnalysisRepository aiAnalysisRepository,
            MatchAccessService matchAccess,
            S3Client s3Client,
            S3Presigner s3Presigner,
            S3Properties s3Properties,
            MediaJobPublisher mediaJobs
    ) {
        this.matchRepository = matchRepository;
        this.videoRepository = videoRepository;
        this.aiAnalysisRepository = aiAnalysisRepository;
        this.matchAccess = matchAccess;
        this.s3Client = s3Client;
        this.s3Presigner = s3Presigner;
        this.s3Properties = s3Properties;
        this.mediaJobs = mediaJobs;
    }

    private String getVideoBucket() {
        return (s3Properties.bucket() != null && s3Properties.bucket().videos() != null)
                ? s3Properties.bucket().videos()
                : "badminton-videos";
    }

    /** An MP4 starts with a box whose type, bytes 4 to 7, is "ftyp"; a renamed file of another kind does not. */
    static boolean looksLikeMp4(byte[] head) {
        return head != null && head.length >= 12
                && head[4] == 'f' && head[5] == 't' && head[6] == 'y' && head[7] == 'p';
    }

    private static ApiException notAnMp4() {
        return ApiException.badRequest("ERR_INVALID_VIDEO_FILE",
                "File này bị hỏng hoặc không phải video MP4. Hãy chọn file khác.");
    }

    /** The key getPresignedUploadUrl hands out for this match. The client sends it back, so it is not trusted. */
    static boolean isUploadPathOf(Long matchId, String storagePath) {
        return storagePath != null
                && storagePath.matches("matches/" + matchId + "/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\\.mp4");
    }

    private static void requireNotAnalyzing(Match match) {
        if ("ANALYZING".equals(match.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorType.VALIDATION, "ERR_MATCH_ANALYZING",
                    "Trận đang được phân tích, không thể đổi video lúc này.");
        }
    }

    /**
     * Points the match at an uploaded file. What the previous video left on the row (a YouTube link and its
     * segment, the length, the thumbnail) goes, and so does its analysis: an old failure is not the new video's.
     */
    private Video saveUploadedVideo(Match match, String fileName, String storagePath, Long fileSize) {
        Video video = videoRepository.findByMatchId(match.getId()).orElse(Video.builder().match(match).build());
        video.setVideoSourceType("MINIO_UPLOAD");
        video.setYoutubeUrl(null);
        video.setYoutubeVideoId(null);
        video.setSegmentStartSeconds(null);
        video.setSegmentEndSeconds(null);
        video.setFileName(fileName);
        video.setStoragePath(storagePath);
        video.setFileSize(fileSize);
        return saveReadyVideo(match, video);
    }

    private Video saveReadyVideo(Match match, Video video) {
        video.setDurationSeconds(null);
        video.setThumbnailPath(null);
        video.setStatus("READY");
        Video saved = videoRepository.saveAndFlush(video);
        match.setStatus("READY");
        matchRepository.saveAndFlush(match);
        // Last: the bulk update clears the persistence context.
        aiAnalysisRepository.demoteAllCurrentByMatchId(match.getId());
        return saved;
    }

    private String getPublicUrl() {
        return s3Properties.publicUrl() != null ? s3Properties.publicUrl() : "";
    }

    /** Kiểm tra dung lượng và định dạng video, trả về phần mở rộng (vd ".mp4"). */
    private String validateVideoFile(Long matchId, String fileName, Long fileSize) {
        if (fileSize != null && fileSize > MAX_VIDEO_SIZE) {
            log.warn("Dung lượng video vượt quá 2GB: matchId={}, size={}", matchId, fileSize);
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorType.VALIDATION,
                    "ERR_VIDEO_TOO_LARGE",
                    "Dung lượng video không được vượt quá 2GB."
            );
        }

        String ext = "";
        if (fileName != null && fileName.lastIndexOf(".") != -1) {
            ext = fileName.substring(fileName.lastIndexOf(".")).toLowerCase(Locale.ROOT);
        }
        if (!ALLOWED_EXTENSIONS.contains(ext)) {
            log.warn("Định dạng video không được hỗ trợ: matchId={}, fileName={}", matchId, fileName);
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorType.VALIDATION,
                    "ERR_INVALID_FILE_TYPE",
                    "Định dạng video không được hỗ trợ. Vui lòng chọn file MP4."
            );
        }
        return ext;
    }

    @Transactional
    public VideoUploadUrlResponse getPresignedUploadUrl(Long matchId, VideoUploadUrlRequest request, String userEmail) {
        Match match = matchAccess.requireOwnerOr(matchId, userEmail, Permission.ADMIN_MATCH_EDIT);
        requireNotAnalyzing(match);

        // 1–2. Kiểm tra dung lượng 2GB (NFR-VID-01) và định dạng file
        String ext = validateVideoFile(matchId, request.getFileName(), request.getFileSize());

        // 3. Tạo đường dẫn lưu trữ độc nhất
        String storagePath = "matches/" + matchId + "/" + UUID.randomUUID() + ext;

        // 4. Sinh S3 Presigned PUT URL thời hạn 15 phút (900s)
        String uploadUrl;
        try {
            PutObjectRequest putReq = PutObjectRequest.builder()
                    .bucket(getVideoBucket())
                    .key(storagePath)
                    // Signed: the link accepts only a file of the size that was checked above.
                    .contentLength(request.getFileSize())
                    .build();

            PutObjectPresignRequest presignRequest = PutObjectPresignRequest.builder()
                    .signatureDuration(Duration.ofMinutes(15))
                    .putObjectRequest(putReq)
                    .build();

            uploadUrl = s3Presigner.presignPutObject(presignRequest).url().toString();
        } catch (Exception e) {
            log.error("Không thể sinh Presigned Upload URL: matchId={}, err={}", matchId, e.getMessage(), e);
            throw new ApiException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    ErrorType.SYSTEM,
                    "ERR_S3_PRESIGN_FAILED",
                    "Lỗi hệ thống: Không thể khởi tạo liên kết tải lên video."
            );
        }

        // 5. Tạo bản ghi video ở trạng thái UPLOADING. Khi đổi video, giữ video cũ tới lúc file mới tải xong.
        Optional<Video> existing = videoRepository.findByMatchId(matchId);
        if (existing.isEmpty() || !"READY".equals(existing.get().getStatus())) {
            Video video = existing.orElse(Video.builder().match(match).build());
            video.setFileName(request.getFileName());
            video.setStoragePath(storagePath);
            video.setFileSize(request.getFileSize());
            video.setMimeType(request.getMimeType() != null ? request.getMimeType() : "video/mp4");
            video.setStatus("UPLOADING");
            videoRepository.save(video);
        }

        log.info("Đã sinh Presigned Upload URL cho match ID={}: storagePath={}", matchId, storagePath);

        VideoUploadUrlResponse response = VideoUploadUrlResponse.builder()
                .uploadUrl(uploadUrl)
                .storagePath(storagePath)
                .expiresInSeconds(900)
                .build();
        if (request.getFileSize() > PART_SIZE) {
            addPartLinks(response, request.getFileSize());
        }
        return response;
    }

    /** Sizes of the parts of a file, in order; only the last one is smaller than PART_SIZE. */
    static List<Long> partSizes(long fileSize) {
        List<Long> sizes = new ArrayList<>();
        for (long offset = 0; offset < fileSize; offset += PART_SIZE) {
            sizes.add(Math.min(PART_SIZE, fileSize - offset));
        }
        return sizes;
    }

    /** One connection to storage is slow, several at once are not. Without part links the client sends the whole file. */
    private void addPartLinks(VideoUploadUrlResponse response, long fileSize) {
        String key = response.getStoragePath();
        try {
            String uploadId = s3Client.createMultipartUpload(CreateMultipartUploadRequest.builder()
                    .bucket(getVideoBucket()).key(key).build()).uploadId();
            List<String> urls = new ArrayList<>();
            for (long size : partSizes(fileSize)) {
                UploadPartRequest part = UploadPartRequest.builder()
                        .bucket(getVideoBucket()).key(key).uploadId(uploadId)
                        .partNumber(urls.size() + 1)
                        .contentLength(size) // signed, as for the whole file
                        .build();
                urls.add(s3Presigner.presignUploadPart(UploadPartPresignRequest.builder()
                        .signatureDuration(PART_LINK_TTL).uploadPartRequest(part).build()).url().toString());
            }
            response.setUploadId(uploadId);
            response.setPartSize(PART_SIZE);
            response.setPartUrls(urls);
        } catch (Exception e) {
            log.warn("Không tạo được link tải lên nhiều phần cho {}: {}", key, e.getMessage());
        }
    }

    /** Joins the parts the browser sent. A repeated call finds the upload already joined. */
    private void joinParts(String storagePath, String uploadId) {
        try {
            List<CompletedPart> parts = s3Client.listPartsPaginator(ListPartsRequest.builder()
                            .bucket(getVideoBucket()).key(storagePath).uploadId(uploadId).build())
                    .parts().stream()
                    .map(part -> CompletedPart.builder().partNumber(part.partNumber()).eTag(part.eTag()).build())
                    .toList();
            s3Client.completeMultipartUpload(CompleteMultipartUploadRequest.builder()
                    .bucket(getVideoBucket()).key(storagePath).uploadId(uploadId)
                    .multipartUpload(upload -> upload.parts(parts)).build());
        } catch (NoSuchUploadException e) {
            log.info("Các phần của {} đã được ghép trước đó", storagePath);
        } catch (Exception e) {
            log.error("Không ghép được các phần của video {}: {}", storagePath, e.getMessage());
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, ErrorType.SYSTEM, "ERR_S3_JOIN_FAILED",
                    "Chưa ghép được file video vừa tải lên. Vui lòng thử lại.");
        }
    }

    @Transactional
    public VideoResponse completeVideoUpload(Long matchId, VideoCompleteRequest request, String userEmail) {
        Match match = matchAccess.requireOwnerOr(matchId, userEmail, Permission.ADMIN_MATCH_EDIT);

        requireNotAnalyzing(match);

        String storagePath = request.getStoragePath().trim();
        if (!isUploadPathOf(matchId, storagePath)) {
            log.warn("Đường dẫn video không thuộc trận: matchId={}, path={}", matchId, storagePath);
            throw ApiException.badRequest("ERR_INVALID_STORAGE_PATH", "File video không thuộc trận đấu này.");
        }

        if (request.getUploadId() != null && !request.getUploadId().isBlank()) {
            joinParts(storagePath, request.getUploadId());
        }

        // 1. Kiểm tra sự tồn tại thực tế của file trên S3
        HeadObjectResponse stat;
        try {
            stat = s3Client.headObject(
                    HeadObjectRequest.builder()
                            .bucket(getVideoBucket())
                            .key(storagePath)
                            .build()
            );
        } catch (Exception e) {
            log.error("Kiểm tra file trên S3 thất bại: bucket={}, path={}, err={}",
                    getVideoBucket(), storagePath, e.getMessage());
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorType.VALIDATION,
                    "ERR_VIDEO_FILE_NOT_FOUND",
                    "Không tìm thấy file video trên hệ thống lưu trữ. Vui lòng tải lên lại."
            );
        }

        // A part that never arrived would leave a shorter, broken video.
        if (request.getUploadId() != null && !request.getFileSize().equals(stat.contentLength())) {
            deleteUpload(storagePath);
            throw ApiException.badRequest("ERR_VIDEO_INCOMPLETE", "File video tải lên bị thiếu. Vui lòng tải lên lại.");
        }
        requireStoredMp4(storagePath, stat.contentLength());

        // 2. Video và trận chuyển sang READY
        Video savedVideo = saveUploadedVideo(match, request.getFileName().trim(), storagePath,
                stat.contentLength() != null ? stat.contentLength() : request.getFileSize());

        log.info("Xác nhận hoàn tất upload video cho match ID={}: size={} bytes", matchId, stat.contentLength());
        mediaJobs.requestThumbnailAfterCommit(matchId, savedVideo.getStoragePath());

        return mapToVideoResponse(savedVideo);
    }

    /** The browser wrote this file straight to storage, so its content is checked here; a bad one is removed. */
    private void requireStoredMp4(String storagePath, Long size) {
        if (size != null && size > MAX_VIDEO_SIZE) {
            deleteUpload(storagePath);
            throw ApiException.badRequest("ERR_VIDEO_TOO_LARGE", "Dung lượng video không được vượt quá 2GB.");
        }
        byte[] head = new byte[0];
        if (size == null || size >= 12) {
            try {
                head = s3Client.getObjectAsBytes(GetObjectRequest.builder()
                        .bucket(getVideoBucket()).key(storagePath).range("bytes=0-11").build()).asByteArray();
            } catch (Exception e) {
                log.error("Không đọc được đầu file video: path={}, err={}", storagePath, e.getMessage());
                throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, ErrorType.SYSTEM, "ERR_S3_READ_FAILED",
                        "Chưa kiểm tra được file video. Vui lòng thử lại.");
            }
        }
        if (!looksLikeMp4(head)) {
            deleteUpload(storagePath);
            throw notAnMp4();
        }
    }

    private void deleteUpload(String storagePath) {
        try {
            s3Client.deleteObject(DeleteObjectRequest.builder().bucket(getVideoBucket()).key(storagePath).build());
        } catch (Exception e) {
            log.warn("Không xóa được file video không hợp lệ {}: {}", storagePath, e.getMessage());
        }
    }

    @Transactional
    public VideoResponse uploadVideoDirectly(Long matchId, MultipartFile file, String userEmail) {
        Match match = matchAccess.requireOwnerOr(matchId, userEmail, Permission.ADMIN_MATCH_EDIT);

        requireNotAnalyzing(match);

        // Đường dự phòng phải chặn giống Presigned URL, nếu không file sai định dạng vẫn lọt qua
        String fileName = file.getOriginalFilename();
        String ext = validateVideoFile(matchId, fileName, file.getSize());
        try (InputStream in = file.getInputStream()) {
            if (!looksLikeMp4(in.readNBytes(12))) {
                throw notAnMp4();
            }
        } catch (IOException e) {
            throw notAnMp4();
        }

        String storagePath = "matches/" + matchId + "/" + UUID.randomUUID() + ext;

        try {
            PutObjectRequest putReq = PutObjectRequest.builder()
                    .bucket(getVideoBucket())
                    .key(storagePath)
                    .build();

            s3Client.putObject(putReq, RequestBody.fromInputStream(file.getInputStream(), file.getSize()));
        } catch (Exception e) {
            log.error("Tải video lên S3 trực tiếp thất bại: matchId={}, err={}", matchId, e.getMessage(), e);
            throw new ApiException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    ErrorType.SYSTEM,
                    "ERR_S3_UPLOAD_FAILED",
                    "Không thể lưu trữ file video lên hệ thống Cloud."
            );
        }

        Video savedVideo = saveUploadedVideo(match, fileName != null ? fileName : "video.mp4", storagePath, file.getSize());

        log.info("Xác nhận tải video trực tiếp thành công cho match ID={}: storagePath={}, size={}",
                matchId, storagePath, file.getSize());
        mediaJobs.requestThumbnailAfterCommit(matchId, storagePath);

        return mapToVideoResponse(savedVideo);
    }

    /** youtube.com/watch?v=, youtu.be/, /shorts/, /live/ and /embed/ links, with or without www or m. */
    private static final Pattern YOUTUBE_ID = Pattern.compile(
            "^(?:https?://)?(?:(?:www\\.|m\\.|music\\.)?youtube\\.com/(?:watch\\?(?:.*&)?v=|shorts/|live/|embed/)|youtu\\.be/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$");

    /** The 11-character video id of a YouTube link, or empty when the link is not one. */
    public static Optional<String> parseYoutubeId(String url) {
        if (url == null) return Optional.empty();
        Matcher m = YOUTUBE_ID.matcher(url.trim());
        return m.matches() ? Optional.of(m.group(1)) : Optional.empty();
    }

    /** Shortest part of a YouTube video worth analysing: a few rallies. */
    static final double MIN_SEGMENT_SECONDS = 30;

    /** Analysed part of a YouTube video; null start means from 0, null end means to the end of the video. */
    record Segment(BigDecimal start, BigDecimal end) {
    }

    /**
     * Checks the requested part of a YouTube video. A start of 0 is stored as null, so "the whole video"
     * has a single form. The video length is unknown here; the AI worker checks the end against it.
     */
    static Segment youtubeSegment(Double startSeconds, Double endSeconds) {
        double start = startSeconds == null ? 0 : startSeconds;
        if (start < 0 || (endSeconds != null && endSeconds < 0)) {
            throw ApiException.badRequest("ERR_INVALID_SEGMENT", "Thời điểm bắt đầu và kết thúc không được âm.");
        }
        if (endSeconds != null && endSeconds - start < MIN_SEGMENT_SECONDS) {
            throw ApiException.badRequest("ERR_INVALID_SEGMENT",
                    "Đoạn phân tích phải kết thúc sau thời điểm bắt đầu ít nhất " + (int) MIN_SEGMENT_SECONDS + " giây.");
        }
        return new Segment(
                start > 0 ? BigDecimal.valueOf(start).setScale(2, RoundingMode.HALF_UP) : null,
                endSeconds != null ? BigDecimal.valueOf(endSeconds).setScale(2, RoundingMode.HALF_UP) : null);
    }

    /**
     * Uses a YouTube video as the match video. Nothing is copied to storage: the AI worker downloads the
     * video itself when the analysis starts, and the replay page plays it through the YouTube player.
     */
    @Transactional
    public VideoResponse attachYoutubeVideo(Long matchId, YoutubeVideoRequest request, String userEmail) {
        Match match = matchAccess.requireOwnerOr(matchId, userEmail, Permission.ADMIN_MATCH_EDIT);

        requireNotAnalyzing(match);
        String videoId = parseYoutubeId(request.url()).orElseThrow(() -> new ApiException(
                HttpStatus.BAD_REQUEST, ErrorType.VALIDATION, "ERR_INVALID_YOUTUBE_URL",
                "Link không phải video YouTube. Hãy dán link dạng youtube.com/watch?v=… hoặc youtu.be/…"));
        String canonicalUrl = "https://www.youtube.com/watch?v=" + videoId;
        Segment segment = youtubeSegment(request.startSeconds(), request.endSeconds());

        Video video = videoRepository.findByMatchId(matchId)
                .orElse(Video.builder().match(match).build());
        video.setVideoSourceType("YOUTUBE");
        video.setYoutubeUrl(canonicalUrl);
        video.setYoutubeVideoId(videoId);
        video.setSegmentStartSeconds(segment.start());
        video.setSegmentEndSeconds(segment.end());
        video.setFileName("youtube-" + videoId + ".mp4");
        video.setStoragePath("youtube/" + videoId);
        video.setFileSize(null);
        Video saved = saveReadyVideo(match, video);

        log.info("Gắn video YouTube cho match ID={}: videoId={}, segment={}-{}",
                matchId, videoId, segment.start(), segment.end());
        return mapToVideoResponse(saved);
    }

    @Transactional(readOnly = true)
    public VideoResponse getVideoByMatchId(Long matchId, String userEmail) {
        Match match = matchAccess.findActive(matchId);
        if (!"PUBLISHED".equals(match.getStatus())) {
            matchAccess.requireOwnerOrAdmin(match, userEmail);
        }

        Video video = videoRepository.findByMatchId(matchId)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND,
                        ErrorType.SYSTEM,
                        "ERR_VIDEO_NOT_FOUND",
                        "Trận đấu này chưa có video được tải lên."
                ));

        return mapToVideoResponse(video);
    }

    @Transactional(readOnly = true)
    public VideoResponse getPublicVideoByMatchId(Long matchId) {
        Match match = matchRepository.findByIdAndStatusAndDeletedAtIsNull(matchId, "PUBLISHED")
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND,
                        ErrorType.SYSTEM,
                        "ERR_MATCH_NOT_FOUND",
                        "Không tìm thấy trận đấu công khai với ID: " + matchId
                ));

        Video video = videoRepository.findByMatchId(matchId)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND,
                        ErrorType.SYSTEM,
                        "ERR_VIDEO_NOT_FOUND",
                        "Trận đấu này chưa có thông tin video."
                ));

        return mapToVideoResponse(video);
    }




    public VideoResponse mapToVideoResponse(Video video) {
        String videoUrl;
        if ("YOUTUBE".equalsIgnoreCase(video.getVideoSourceType())) {
            videoUrl = video.getYoutubeUrl();
        } else {
            try {
                GetObjectRequest getReq = GetObjectRequest.builder()
                        .bucket(getVideoBucket())
                        .key(video.getStoragePath())
                        .build();

                GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
                        .signatureDuration(Duration.ofDays(7))
                        .getObjectRequest(getReq)
                        .build();

                videoUrl = s3Presigner.presignGetObject(presignRequest).url().toString();
            } catch (Exception e) {
                log.warn("Không thể sinh Presigned GET URL cho video, dùng direct public URL: {}", e.getMessage());
                videoUrl = getPublicUrl() + "/" + getVideoBucket() + "/" + video.getStoragePath();
            }
        }

        return VideoResponse.builder()
                .id(video.getId())
                .matchId(video.getMatch().getId())
                .fileName(video.getFileName())
                .storagePath(video.getStoragePath())
                .videoUrl(videoUrl)
                .videoSourceType(video.getVideoSourceType() != null ? video.getVideoSourceType() : "MINIO_UPLOAD")
                .youtubeUrl(video.getYoutubeUrl())
                .youtubeVideoId(video.getYoutubeVideoId())
                .segmentStartSeconds(video.getSegmentStartSeconds())
                .segmentEndSeconds(video.getSegmentEndSeconds())
                .mimeType(video.getMimeType())
                .fileSize(video.getFileSize())
                .durationSeconds(video.getDurationSeconds())
                .width(video.getWidth())
                .height(video.getHeight())
                .fps(video.getFps())
                .status(video.getStatus())
                .createdAt(video.getCreatedAt())
                .updatedAt(video.getUpdatedAt())
                .build();
    }
}
