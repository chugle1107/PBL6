package com.badminton.repository;

/**
 * JPQL pieces that compare text without case or Vietnamese accents: FOLD + "m.title" + END. Built on translate(),
 * which PostgreSQL and H2 both have, so no database extension is needed.
 */
public final class SearchText {

    public static final String FOLD = "translate(LOWER(";
    public static final String END = "), "
            + "'áàảãạăắằẳẵặâấầẩẫậđéèẻẽẹêếềểễệíìỉĩịóòỏõọôốồổỗộơớờởỡợúùủũụưứừửữựýỳỷỹỵ', "
            + "'aaaaaaaaaaaaaaaaadeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyy')";

    private SearchText() {
    }
}
