package main

import (
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestGate(t *testing.T) {
	_, network, _ := net.ParseCIDR("192.168.1.0/24")
	g := gate{allowed: network, hosts: []string{"192.168.1.4:8443"}, token: "tag", code: "001122334455", next: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(204) })}
	for _, tt := range []struct {
		path, host, peer, origin, token string
		status                          int
	}{
		{"/", "192.168.1.4:8443", "192.168.1.5:4000", "", "", 200},
		{"/api/v1/session", "192.168.1.4:8443", "192.168.1.5:4000", "", "", 401},
		{"/api/v1/session", "192.168.1.4:8443", "192.168.1.5:4000", "", "tag", 204},
		{"/", "192.168.1.4:8443", "192.168.2.4:4000", "", "tag", 403},
		{"/", "other.local", "192.168.1.5:4000", "", "tag", 403},
		{"/api/v1/memories", "192.168.1.4:8443", "192.168.1.5:4000", "https://other.local", "tag", 403},
		{"/internal/metrics", "192.168.1.4:8443", "192.168.1.5:4000", "", "tag", 404},
	} {
		r := httptest.NewRequest("GET", tt.path, nil)
		r.RemoteAddr = tt.peer
		r.Host = tt.host
		r.Header.Set("Origin", tt.origin)
		r.AddCookie(&http.Cookie{Name: cookieName, Value: tt.token})
		w := httptest.NewRecorder()
		g.ServeHTTP(w, r)
		if w.Code != tt.status {
			t.Errorf("%s got %d want %d", tt.path, w.Code, tt.status)
		}
	}
	for i := 0; i <= 12; i++ {
		r := httptest.NewRequest("POST", "/pair", strings.NewReader("code=000000000000"))
		r.RemoteAddr = "192.168.1.5:4000"
		r.Host = g.hosts[0]
		r.Header.Set("Origin", "https://"+r.Host)
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		w := httptest.NewRecorder()
		g.ServeHTTP(w, r)
		if i < 12 && w.Code != 403 || i == 12 && w.Code != 429 {
			t.Fatal(w.Code)
		}
	}
}

func TestPairResponse(t *testing.T) {
	_, network, _ := net.ParseCIDR("192.168.1.0/24")
	host := "192.168.1.4:8443"
	g := gate{allowed: network, hosts: []string{host}, token: "tag", code: "001122334455"}
	for _, tc := range []struct {
		accept, code string
		expected     int
	}{
		{"application/json", "000000000000", 403},
		{"application/json", g.code, 204},
		{"text/html", g.code, 303},
	} {
		r := httptest.NewRequest("POST", "/pair", strings.NewReader("code="+tc.code))
		r.RemoteAddr = "192.168.1.5:4000"
		r.Host = host
		r.Header.Set("Origin", "https://"+host)
		r.Header.Set("Accept", tc.accept)
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		w := httptest.NewRecorder()
		g.ServeHTTP(w, r)
		if w.Code != tc.expected {
			t.Fatal(w.Code)
		}
		cookies := w.Result().Cookies()
		if tc.expected == 403 {
			if len(cookies) != 0 {
				t.Fatal("Issued a cookie for an invalid code")
			}
			continue
		}
		if len(cookies) != 1 || !cookies[0].Secure || !cookies[0].HttpOnly || cookies[0].Value != g.token || cookies[0].SameSite != http.SameSiteStrictMode {
			t.Fatal("Invalid cookie")
		}
	}
}
