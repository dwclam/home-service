package com.homeservice.chat.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * DTO kết quả đánh dấu đã đọc các tin nhắn từ đối phương trong cuộc hội thoại (UC 13 & UC 24).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MarkConversationReadResponse {

    private Long conversationId;
    private int markedCount;
    private Instant readAt;
}
