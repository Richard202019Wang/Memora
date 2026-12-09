package com.memora.account;

import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;

@Service
class AccountRecovery {
    private final SessionRegistry sessions;
    private final VerificationCodes codes;
    private final Accounts accounts;

    AccountRecovery(SessionRegistry sessions, VerificationCodes codes, Accounts accounts) {
        this.sessions = sessions;
        this.codes = codes;
        this.accounts = accounts;
    }

    boolean reset(Accounts.Account account, String password) {
        if (!accounts.setPassword(account, password)) return false;
        revoke(account, null);
        return true;
    }

    void revoke(Accounts.Account account, String keepSession) {
        if (account.email() != null) codes.invalidate(Mailbox.key(account.email()));
        for (Object principal : sessions.getAllPrincipals()) {
            boolean local = principal instanceof UserDetails user && account.username().equals(user.getUsername());
            boolean google = principal instanceof OidcUser user && SocialLogin.googleKey(user).equals(account.externalId());
            if (local || google) {
                sessions.getAllSessions(principal, false).stream()
                        .filter(session -> !session.getSessionId().equals(keepSession))
                        .forEach(session -> session.expireNow());
            }
        }
    }
}
