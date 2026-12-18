package com.homeservice.favorite.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(
        name = "customer_favorite_providers",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_fav_customer_provider", columnNames = {"customer_id", "provider_id"})
        },
        indexes = {
                @Index(name = "idx_fav_providers_customer_created", columnList = "customer_id, created_at")
        }
)
@Getter
@Setter
@NoArgsConstructor
public class CustomerFavoriteProvider {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "customer_id", nullable = false)
    private Long customerId;

    @Column(name = "provider_id", nullable = false)
    private Long providerId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    public void prePersist() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }
}
