package com.homeservice.catalog;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DisplayName("P0 - Kiểm thử truy cập công khai danh mục, dịch vụ, lịch rảnh & hồ sơ NCC cho khách chưa đăng nhập")
class PublicCatalogAccessIntegrationTests {

    @Autowired
    private MockMvc mvc;

    @Test
    @DisplayName("Khách chưa đăng nhập gọi GET /api/public/categories/tree và /api/public/services -> 200 OK")
    void guestCanBrowsePublicCategoriesAndServices() throws Exception {
        mvc.perform(get("/api/public/categories/tree"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        mvc.perform(get("/api/public/services"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        mvc.perform(get("/api/v1/public/services"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    @DisplayName("Khách gửi kèm Bearer token hết hạn/hỏng lên /api/public/services vẫn được phép xem -> 200 OK")
    void staleBearerTokenDoesNotBlockPublicCatalog() throws Exception {
        mvc.perform(get("/api/public/services")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer invalid.expired.token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    @DisplayName("Khách chưa đăng nhập gọi /api/public/services/999999, /available-slots và /api/public/providers/999999 -> không bị chặn 401/403 (trả 404 vì không tồn tại)")
    void guestCanReachPublicDetailSlotsAndProviderEndpointsWithoutAuth() throws Exception {
        mvc.perform(get("/api/public/services/999999"))
                .andExpect(status().isNotFound());

        mvc.perform(get("/api/v1/public/services/999999/available-slots"))
                .andExpect(status().isNotFound());

        mvc.perform(get("/api/public/providers/999999"))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Đường dẫn /api/v1/customer/services vẫn giữ nguyên yêu cầu đăng nhập CUSTOMER -> 401 khi thiếu token")
    void customerPrefixedEndpointsRemainProtected() throws Exception {
        mvc.perform(get("/api/v1/customer/services"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/customer/services/999999/available-slots"))
                .andExpect(status().isUnauthorized());
    }
}
