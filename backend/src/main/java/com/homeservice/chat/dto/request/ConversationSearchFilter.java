package com.homeservice.chat.dto.request;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Tham số tìm kiếm, lọc và phân trang danh sách hội thoại Chat Khách hàng – Nhà cung cấp (UC 13 & UC 24).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ConversationSearchFilter {

    /**
     * Từ khóa tìm kiếm gần đúng:
     * - UC 13 (Khách): tìm theo businessName / displayName của NCC.
     * - UC 24 (NCC): tìm theo displayName / phone của Khách hàng.
     */
    private String keyword;

    /**
     * Nếu true: chỉ lấy các cuộc hội thoại có ít nhất 1 tin nhắn chưa đọc từ đối phương.
     */
    private Boolean unreadOnly;

    @Builder.Default
    private Integer page = 0;

    @Builder.Default
    private Integer size = 20;
}
