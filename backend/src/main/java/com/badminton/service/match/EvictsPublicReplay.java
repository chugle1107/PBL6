package com.badminton.service.match;

import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Caching;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Drops the cached public Replay data of the match whose id is the method's {@code id} parameter, and the
 * cached player directory and profiles.
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@Caching(evict = {
        @CacheEvict(cacheNames = {"publicVideo", "publicEvents", "publicRallies", "publicStatistics"}, key = "#id"),
        // A profile sums up many matches, so any of them changing drops the cached profiles.
        @CacheEvict(cacheNames = {"playerProfile", "playerDirectory"}, allEntries = true)
})
public @interface EvictsPublicReplay {
}
