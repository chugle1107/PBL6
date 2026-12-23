package com.badminton.util;

import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

import static org.assertj.core.api.Assertions.assertThat;

class PagingTest {

    @Test
    void outOfRangeValuesAreBroughtIntoRange() {
        assertThat(Paging.of(-1, 0, 100, Sort.unsorted())).isEqualTo(PageRequest.of(0, 1));
        assertThat(Paging.of(2, 100000, 100, Sort.unsorted())).isEqualTo(PageRequest.of(2, 100));
        assertThat(Paging.of(3, 12, 100, Sort.by("id"))).isEqualTo(PageRequest.of(3, 12, Sort.by("id")));
    }
}
