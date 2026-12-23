package com.badminton.util;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

/** Page numbers and sizes from a request, brought into range: PageRequest.of throws on them, a 500 for the caller. */
public final class Paging {

    public static final int MAX_SIZE = 100;
    /** For admin lists, which the browser loads whole. */
    public static final int MAX_ADMIN_SIZE = 1000;

    private Paging() {
    }

    public static PageRequest of(int page, int size, int maxSize, Sort sort) {
        return PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), maxSize), sort);
    }
}
