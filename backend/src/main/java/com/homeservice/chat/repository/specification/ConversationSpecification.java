package com.homeservice.chat.repository.specification;

import com.homeservice.account.entity.Account;
import com.homeservice.chat.dto.request.ConversationSearchFilter;
import com.homeservice.chat.entity.Conversation;
import com.homeservice.chat.entity.Message;
import com.homeservice.chat.enums.ConversationType;
import com.homeservice.provider.entity.ProviderProfile;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * JPA Specification lọc danh sách hội thoại Chat Khách hàng – Nhà cung cấp (UC 13 & UC 24).
 */
public class ConversationSpecification {

    private ConversationSpecification() {
        // Utility class
    }

    public static Specification<Conversation> forCustomer(Long customerId, ConversationSearchFilter filter) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            // Tách biệt tuyệt đối PROVIDER với SUPPORT và chống IDOR theo customerId
            predicates.add(cb.equal(root.get("type"), ConversationType.PROVIDER));
            predicates.add(cb.equal(root.get("customer").get("id"), customerId));

            if (filter != null) {
                if (filter.getKeyword() != null && !filter.getKeyword().trim().isEmpty()) {
                    String pattern = "%" + filter.getKeyword().trim().toLowerCase(Locale.ROOT) + "%";
                    Join<Conversation, ProviderProfile> providerJoin = root.join("provider", JoinType.LEFT);
                    Join<ProviderProfile, Account> providerAccountJoin = providerJoin.join("account", JoinType.LEFT);
                    Predicate matchBusiness = cb.like(cb.lower(providerJoin.get("businessName")), pattern);
                    Predicate matchDisplay = cb.like(cb.lower(providerAccountJoin.get("displayName")), pattern);
                    predicates.add(cb.or(matchBusiness, matchDisplay));
                }

                if (Boolean.TRUE.equals(filter.getUnreadOnly()) && query != null) {
                    Subquery<Long> unreadSubquery = query.subquery(Long.class);
                    Root<Message> msgRoot = unreadSubquery.from(Message.class);
                    unreadSubquery.select(cb.literal(1L)).where(
                            cb.equal(msgRoot.get("conversation"), root),
                            cb.notEqual(msgRoot.get("sender").get("id"), customerId),
                            cb.isNull(msgRoot.get("readAt"))
                    );
                    predicates.add(cb.exists(unreadSubquery));
                }
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }

    public static Specification<Conversation> forProvider(Long providerId, ConversationSearchFilter filter) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            // Tách biệt tuyệt đối PROVIDER với SUPPORT và chống IDOR theo providerId
            predicates.add(cb.equal(root.get("type"), ConversationType.PROVIDER));
            predicates.add(cb.equal(root.get("provider").get("accountId"), providerId));

            if (filter != null) {
                if (filter.getKeyword() != null && !filter.getKeyword().trim().isEmpty()) {
                    String pattern = "%" + filter.getKeyword().trim().toLowerCase(Locale.ROOT) + "%";
                    Join<Conversation, Account> customerJoin = root.join("customer", JoinType.INNER);
                    Predicate matchName = cb.like(cb.lower(customerJoin.get("displayName")), pattern);
                    Predicate matchPhone = cb.like(cb.lower(cb.coalesce(customerJoin.get("phone"), "")), pattern);
                    predicates.add(cb.or(matchName, matchPhone));
                }

                if (Boolean.TRUE.equals(filter.getUnreadOnly()) && query != null) {
                    Subquery<Long> unreadSubquery = query.subquery(Long.class);
                    Root<Message> msgRoot = unreadSubquery.from(Message.class);
                    unreadSubquery.select(cb.literal(1L)).where(
                            cb.equal(msgRoot.get("conversation"), root),
                            cb.notEqual(msgRoot.get("sender").get("id"), providerId),
                            cb.isNull(msgRoot.get("readAt"))
                    );
                    predicates.add(cb.exists(unreadSubquery));
                }
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }
}
