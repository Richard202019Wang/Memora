// Local HTTPS bridge. Only a paired browser can reach the loopback Memora web app.
package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	_ "embed"
	"encoding/hex"
	"encoding/pem"
	"flag"
	"fmt"
	"html/template"
	"log"
	"math/big"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

//go:embed pair.html
var pairing string

//go:embed setup.html
var setup string

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}
func save(name string, b []byte) {
	f := must(os.CreateTemp(".", "new-*"))
	defer os.Remove(f.Name())
	must(f.Write(b))
	if err := f.Close(); err != nil {
		panic(err)
	}
	if err := os.Rename(f.Name(), name); err != nil {
		panic(err)
	}
}
func serial() *big.Int { return must(rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 126))) }
func certificates(ip net.IP, hostname string) (tls.Certificate, []byte) {
	if _, err := os.Stat("device.pem"); err == nil {
		existing := must(tls.LoadX509KeyPair("device.pem", "device.key"))
		root := must(os.ReadFile("Memora.cer"))
		leaf := must(x509.ParseCertificate(existing.Certificate[0]))
		issuer := must(x509.ParseCertificate(root))
		if leaf.CheckSignatureFrom(issuer) == nil && leaf.VerifyHostname(ip.String()) == nil && leaf.NotAfter.After(time.Now().Add(24*time.Hour)) {
			return existing, root
		}
		log.Fatal("Address or certificate changed. Run the renew command on this Mac, then pair again.")
	}
	// Issue exactly one leaf. Never write the signing key to disk.
	parent := must(ecdsa.GenerateKey(elliptic.P256(), rand.Reader))
	key := must(ecdsa.GenerateKey(elliptic.P256(), rand.Reader))
	now := time.Now()
	ca := &x509.Certificate{SerialNumber: serial(), Subject: pkix.Name{CommonName: "Memora Local " + ip.String()}, NotBefore: now.Add(-time.Hour), NotAfter: now.Add(180 * 24 * time.Hour), IsCA: true, BasicConstraintsValid: true, MaxPathLenZero: true, KeyUsage: x509.KeyUsageCertSign | x509.KeyUsageCRLSign}
	root := must(x509.CreateCertificate(rand.Reader, ca, ca, &parent.PublicKey, parent))
	cert := &x509.Certificate{SerialNumber: serial(), Subject: pkix.Name{CommonName: ip.String()}, NotBefore: ca.NotBefore, NotAfter: ca.NotAfter, KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}, BasicConstraintsValid: true, IPAddresses: []net.IP{ip}}
	if hostname != "" {
		cert.DNSNames = []string{hostname}
	}
	der := must(x509.CreateCertificate(rand.Reader, cert, ca, &key.PublicKey, parent))
	save("Memora.cer", root)
	save("device.key", pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: must(x509.MarshalPKCS8PrivateKey(key))}))
	save("device.pem", pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}))
	return must(tls.LoadX509KeyPair("device.pem", "device.key")), root
}
func same(a, b string) bool { return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1 }

type gate struct {
	allowed     *net.IPNet
	hosts       []string
	code, token string
	next        http.Handler
	mu          sync.Mutex
	until       time.Time
	attempts    int
}

const cookieName = "__Host-MemoraPhone"

func (g *gate) permitAttempt() bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if time.Now().After(g.until) {
		g.until = time.Now().Add(time.Minute)
		g.attempts = 0
	}
	g.attempts++
	return g.attempts <= 12
}
func (g *gate) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	peer, _, _ := net.SplitHostPort(r.RemoteAddr)
	hostOK := false
	for _, host := range g.hosts {
		if strings.EqualFold(host, r.Host) {
			hostOK = true
		}
	}
	origin := r.Header.Get("Origin")
	if !hostOK || !g.allowed.Contains(net.ParseIP(peer)) || r.URL.IsAbs() || origin != "" && !strings.EqualFold(origin, "https://"+r.Host) || r.Header.Get("Sec-Fetch-Site") == "cross-site" && r.Method != "GET" {
		http.Error(w, "This connection is not allowed.", 403)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Referrer-Policy", "same-origin")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Permissions-Policy", "microphone=(self), geolocation=()")
	if r.URL.Path == "/pair" && r.Method == "POST" {
		r.Body = http.MaxBytesReader(w, r.Body, 1024)
		if origin == "" || !g.permitAttempt() {
			http.Error(w, "Please wait a minute. 请稍等一分钟。", 429)
			return
		}
		if r.ParseForm() != nil || !same(r.PostForm.Get("code"), g.code) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.WriteHeader(403)
			fmt.Fprint(w, strings.Replace(pairing, "<!--error-->", "<p role=alert>Check the code on your Mac. 请核对配对码。</p>", 1))
			return
		}
		http.SetCookie(w, &http.Cookie{Name: cookieName, Value: g.token, Path: "/", MaxAge: 30 * 86400, Secure: true, HttpOnly: true, SameSite: http.SameSiteStrictMode})
		// A native client must receive the cookie before its next request.
		if r.Header.Get("Accept") == "application/json" {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		http.Redirect(w, r, "/", 303)
		return
	}
	cookie, err := r.Cookie(cookieName)
	if err != nil || !same(cookie.Value, g.token) {
		if r.Method == "GET" && (r.URL.Path == "/" || r.URL.Path == "/pair" || r.URL.Path == "/index.html") {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			fmt.Fprint(w, pairing)
		} else {
			w.WriteHeader(http.StatusUnauthorized)
		}
		return
	}
	path := r.URL.Path
	if !(path == "/" || path == "/index.html" || path == "/notes.js" || path == "/assistant.js" || path == "/styles.css" || path == "/sw.js" || strings.HasPrefix(path, "/assets/") || strings.HasPrefix(path, "/api/v1/")) || strings.Contains(path, "..") || strings.ContainsAny(path, ";\\") {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	g.next.ServeHTTP(w, r)
}
func upstream(port int) http.Handler {
	target := must(url.Parse(fmt.Sprintf("http://127.0.0.1:%d", port)))
	return &httputil.ReverseProxy{
		Transport: &http.Transport{Proxy: nil, ResponseHeaderTimeout: 4 * time.Minute, IdleConnTimeout: 60 * time.Second},
		Rewrite: func(p *httputil.ProxyRequest) {
			p.SetURL(target)
			p.Out.Host = target.Host
			// The bridge has already checked Origin and host. Keep Spring's CSRF checks in place.
			p.Out.Header.Del("Origin")
			p.Out.Header.Del("Cookie")
			if session, err := p.In.Cookie("JSESSIONID"); err == nil {
				p.Out.AddCookie(session)
			}
		},
		ModifyResponse: func(r *http.Response) error {
			cookies := r.Cookies()
			r.Header.Del("Set-Cookie")
			for _, c := range cookies {
				if c.Name == "JSESSIONID" {
					c.Secure = true
					c.HttpOnly = true
					c.SameSite = http.SameSiteStrictMode
					r.Header.Add("Set-Cookie", c.String())
				}
			}
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, _ error) {
			http.Error(w, "Start Memora on your Mac. 请在电脑上启动 Memora。", 503)
		},
	}
}
func main() {
	addr := flag.String("address", "", "private IPv4 of the Wi-Fi interface")
	name := flag.String("hostname", "", "optional .local hostname")
	preview := flag.Bool("preview", false, "route only to a dedicated test instance")
	flag.Parse()
	ip := net.ParseIP(*addr).To4()
	if ip == nil || !ip.IsPrivate() {
		log.Fatal("A private LAN address is required.")
	}
	if *name != "" && !strings.HasSuffix(*name, ".local") {
		log.Fatal("Expected a .local hostname")
	}
	var network *net.IPNet
	for _, a := range must(net.InterfaceAddrs()) {
		if n, ok := a.(*net.IPNet); ok && n.IP.Equal(ip) {
			bits, _ := n.Mask.Size()
			if bits < 24 {
				bits = 24
			}
			mask := net.CIDRMask(bits, 32)
			network = &net.IPNet{IP: ip.Mask(mask), Mask: mask}
		}
	}
	if network == nil {
		log.Fatal("Not a current interface")
	}
	port, server := 8443, 8080
	if *preview {
		port, server = 18443, 18150
	}
	host := net.JoinHostPort(ip.String(), fmt.Sprint(port))
	listener := must(net.Listen("tcp4", host))
	cert, root := certificates(ip, *name)
	code := fmt.Sprintf("%012d", must(rand.Int(rand.Reader, big.NewInt(1000000000000))))
	var secret [32]byte
	must(rand.Read(secret[:]))
	gateway := &gate{allowed: network, hosts: []string{host}, code: code, token: hex.EncodeToString(secret[:]), next: upstream(server)}
	if *name != "" {
		gateway.hosts = append(gateway.hosts, net.JoinHostPort(*name, fmt.Sprint(port)))
	}
	home := must(filepath.Abs("connect.html"))
	var out strings.Builder
	if err := template.Must(template.New("local").Parse(setup)).Execute(&out, map[string]string{"URL": "https://" + host + "/", "Code": code, "Fingerprint": fmt.Sprintf("%X", sha256.Sum256(root))}); err != nil {
		panic(err)
	}
	save(home, []byte(out.String()))
	save("bridge.pid", []byte(fmt.Sprint(os.Getpid())))
	save("address", []byte(host))
	app := &http.Server{Handler: gateway, ReadHeaderTimeout: 6 * time.Second, ReadTimeout: 75 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32768, TLSConfig: &tls.Config{Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS12}}
	log.Println("Ready at https://" + host + "/ for " + network.String())
	log.Fatal(app.ServeTLS(listener, "", ""))
}
