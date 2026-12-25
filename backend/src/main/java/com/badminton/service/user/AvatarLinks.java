package com.badminton.service.user;

import com.badminton.config.S3Properties;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

import java.time.Duration;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Links to uploaded avatars. The bucket is private and a signed link lasts 7 days at most, so the link stored
 * with the user is signed again each time the user is read; otherwise the avatar broke a week after the upload.
 */
@Component
@RequiredArgsConstructor
public class AvatarLinks {

    /** The key UserService gives an avatar, at the end of the stored link. */
    private static final Pattern KEY = Pattern.compile("/(user-\\d+-[0-9a-f-]{36}[^/?]*)(\\?|$)");

    private final S3Presigner s3Presigner;
    private final S3Properties s3Properties;

    public String bucket() {
        return s3Properties.bucket() != null && s3Properties.bucket().avatars() != null
                ? s3Properties.bucket().avatars()
                : "badminton-avatars";
    }

    public String sign(String key) {
        return s3Presigner.presignGetObject(GetObjectPresignRequest.builder()
                .signatureDuration(Duration.ofDays(7))
                .getObjectRequest(GetObjectRequest.builder().bucket(bucket()).key(key).build())
                .build()).url().toString();
    }

    /** A fresh link for an uploaded avatar; any other link (a Google picture) as it is. */
    public String refresh(String stored) {
        Matcher m = stored == null ? null : KEY.matcher(stored);
        return m != null && m.find() ? sign(m.group(1)) : stored;
    }
}
