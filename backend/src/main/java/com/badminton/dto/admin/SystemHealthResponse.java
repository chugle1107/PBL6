package com.badminton.dto.admin;

import java.time.OffsetDateTime;

/**
 * Whether analyses can run right now. The GPU worker and the media worker listen on RabbitMQ queues, so a
 * queue with no consumer means its worker is off; the broker itself may be unreachable too.
 */
public record SystemHealthResponse(
        boolean brokerReachable,
        String brokerError,
        QueueState aiQueue,
        QueueState mediaQueue,
        long runningAnalyses,
        long queuedAnalyses,
        /** When the oldest analysis still waiting was asked for. */
        OffsetDateTime oldestQueuedAt,
        /** The last time the GPU worker wrote progress, a result or a failure. */
        OffsetDateTime lastWorkerActivityAt,
        /** Median seconds of work per analysis completed in the last 30 days, and per minute of video; null without one. */
        Double medianAnalysisSeconds,
        Double medianSecondsPerVideoMinute,
        int timedAnalyses,
        Storage storage,
        OffsetDateTime checkedAt
) {
    /** Messages waiting in a queue and the workers listening on it; null when the queue does not exist yet. */
    public record QueueState(String name, long messages, long consumers) {}

    public record Storage(long uploadedVideos, long uploadedVideoBytes, long youtubeVideos,
                          long highlightReels, long highlightBytes) {}
}
