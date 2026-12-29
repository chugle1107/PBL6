package com.badminton.dto.video;

import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VideoUploadUrlResponse {
    private String uploadUrl;
    private String storagePath;
    private Integer expiresInSeconds;
    /** Larger files only: PUT each {@code partSize} bytes to its own link, several at a time; uploadUrl still takes the whole file. */
    private String uploadId;
    private Long partSize;
    private List<String> partUrls;
}

