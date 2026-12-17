package com.homeservice.service.enums;

// Cách sắp xếp kết quả tìm kiếm dịch vụ
public enum ServiceSort {
    NEWEST,       // Mới nhất trước (mặc định)
    POPULAR_DESC, // Phổ biến nhất (nhiều đơn hoàn thành & đánh giá nhất)
    RATING_DESC,  // Đánh giá cao nhất
    PRICE_ASC,    // Giá thấp đến cao
    PRICE_DESC    // Giá cao đến thấp
}
