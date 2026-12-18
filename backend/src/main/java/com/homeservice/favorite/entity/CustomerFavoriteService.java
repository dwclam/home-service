package com.homeservice.favorite.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(
        name = "customer_favorite_services",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_fav_customer_service", columnNames = {"customer_id", "service_id"})
        },
        indexes = {
                @Index(name = "idx_fav_services_customer_created", columnList = "customer_id, created_at")
        }
)
@Getter
@Setter
@NoArgsConstructor
public class CustomerFavoriteService {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "customer_id", nullable = false)
    private Long customerId;

    @Column(name = "service_id", nullable = false)
    private Long serviceId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    public void prePersist() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }
}
