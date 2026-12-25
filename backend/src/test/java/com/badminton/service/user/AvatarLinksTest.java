package com.badminton.service.user;

import com.badminton.config.S3Properties;
import org.junit.jupiter.api.Test;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

import static org.assertj.core.api.Assertions.assertThat;

class AvatarLinksTest {

    private final AvatarLinks links = new AvatarLinks(
            S3Presigner.builder().region(Region.AP_SOUTHEAST_1)
                    .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("id", "test")))
                    .build(),
            new S3Properties(null, null, null, null, null, null, false, new S3Properties.Bucket("videos", "avatars")));

    @Test
    void anUploadedAvatarGetsAFreshLinkForTheSameFile() {
        String key = "user-7-0c1d2e3f-1111-2222-3333-444455556666.png";

        String fresh = links.refresh("https://old-host/avatars/" + key + "?X-Amz-Date=20200101T000000Z&X-Amz-Expires=604800");

        assertThat(fresh).contains("avatars").contains("/" + key + "?").contains("X-Amz-Signature=")
                .doesNotContain("old-host").doesNotContain("X-Amz-Date=20200101");
    }

    @Test
    void otherLinksAreKept() {
        assertThat(links.refresh("https://lh3.googleusercontent.com/a/photo=s96-c"))
                .isEqualTo("https://lh3.googleusercontent.com/a/photo=s96-c");
        assertThat(links.refresh(null)).isNull();
    }
}
