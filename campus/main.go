// The personal server binds only to loopback. A managed installation requires
// an explicit HTTPS origin and a certificate. Neither mode has a general proxy.
package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"strings"
	"time"
)

//go:embed page.gz
var pageZip []byte

const upstream = "https://token.xmu.edu.cn/v1/"
const home = "http://127.0.0.1:19217"
const inputLimit = 128 << 10
const outputLimit = 1000000

var apiKey = regexp.MustCompile("^Bearer [!-~]{6,}$")
var modelID = regexp.MustCompile("^[a-zA-Z0-9][a-zA-Z0-9._:/@+-]{0,159}$")

type gateway struct {
	origin, host, ticket, csp string
	page                      []byte
	client                    *http.Client
	slots                     chan struct{}
}

func newGateway(origin string, managed bool) (*gateway, error) {
	u, err := url.Parse(origin)
	if err != nil || u.User != nil || u.Hostname() == "" || origin != u.Scheme+"://"+u.Host ||
		(managed && u.Scheme != "https") || (!managed && origin != home) {
		return nil, errors.New("访问地址无效")
	}
	var random [32]byte
	if _, err = rand.Read(random[:]); err != nil {
		return nil, err
	}
	ticket := base64.RawURLEncoding.EncodeToString(random[:])
	zip, err := gzip.NewReader(bytes.NewReader(pageZip))
	if err != nil {
		return nil, err
	}
	defer zip.Close()
	page, err := io.ReadAll(zip)
	if err != nil {
		return nil, err
	}
	mode := "personal"
	if managed {
		mode = "managed"
	}
	meta := "<meta name=\"luwen-xmu\" content=\"" + mode + "\"><meta name=\"luwen-session\" content=\"" + ticket + "\">"
	page = bytes.Replace(page, []byte("</head>"), []byte(meta+"</head>"), 1)
	script := bytes.LastIndex(page, []byte("<script>"))
	end := bytes.LastIndex(page, []byte("</script>"))
	if script < 0 || end <= script+8 {
		return nil, errors.New("页面不完整")
	}
	digest := sha256.Sum256(page[script+8 : end])
	csp := "default-src 'none'; script-src 'sha256-" + base64.StdEncoding.EncodeToString(digest[:]) +
		"'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'self' https:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
	transport := &http.Transport{Proxy: nil, DialContext: (&net.Dialer{Timeout: 12 * time.Second}).DialContext,
		TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12}, TLSHandshakeTimeout: 12 * time.Second,
		IdleConnTimeout: 45 * time.Second, MaxIdleConns: 8, MaxConnsPerHost: 24, ForceAttemptHTTP2: true}
	client := &http.Client{Transport: transport, Timeout: 238 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	size := 4
	if managed {
		size = 24
	}
	return &gateway{origin, u.Host, ticket, csp, page, client, make(chan struct{}, size)}, nil
}

func fail(w http.ResponseWriter, n int) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(n)
	io.WriteString(w, "{}")
}

type message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}
type thinking struct {
	Type string `json:"type"`
}
type completion struct {
	Model          string    `json:"model"`
	Messages       []message `json:"messages"`
	MaxTokens      int       `json:"max_tokens"`
	Thinking       *thinking `json:"thinking,omitempty"`
	Effort         string    `json:"reasoning_effort,omitempty"`
	EnableThinking *bool     `json:"enable_thinking,omitempty"`
	ThinkingBudget int       `json:"thinking_budget,omitempty"`
}

func bodyFor(data []byte, key string) ([]byte, bool) {
	var p completion
	d := json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	if d.Decode(&p) != nil || d.Decode(new(any)) != io.EOF || !modelID.MatchString(p.Model) ||
		len(p.Messages) != 2 || p.Messages[0].Role != "system" || p.Messages[1].Role != "user" ||
		p.MaxTokens < 1 || p.MaxTokens > 16384 || strings.Contains(p.Model, key) {
		return nil, false
	}
	for _, m := range p.Messages {
		if len(m.Content) == 0 || strings.Contains(m.Content, key) {
			return nil, false
		}
	}
	switch p.Effort {
	case "", "none", "minimal", "low", "medium", "high", "xhigh", "max":
	default:
		return nil, false
	}
	if p.Thinking != nil && p.Thinking.Type != "enabled" && p.Thinking.Type != "disabled" {
		return nil, false
	}
	if p.EnableThinking != nil && (p.Effort != "" || p.Thinking != nil) {
		return nil, false
	}
	if p.ThinkingBudget != 0 && (p.EnableThinking == nil || !*p.EnableThinking ||
		(p.ThinkingBudget != 1024 && p.ThinkingBudget != 4096 && p.ThinkingBudget != 8192)) {
		return nil, false
	}
	data, err := json.Marshal(p)
	return data, err == nil
}

func reply(data []byte, models bool, key string) ([]byte, bool) {
	// Return only what the research UI needs. Drop raw reasoning, account metadata,
	// diagnostics, upstream headers and all fields an endpoint might reflect.
	if models {
		var v struct {
			Data []struct {
				ID string `json:"id"`
			}
		}
		if json.Unmarshal(data, &v) != nil || v.Data == nil {
			return nil, false
		}
		ids := make([]map[string]string, 0)
		for _, r := range v.Data {
			if modelID.MatchString(r.ID) && !strings.Contains(r.ID, key) {
				ids = append(ids, map[string]string{"id": r.ID})
			}
			if len(ids) == 500 {
				break
			}
		}
		z, _ := json.Marshal(map[string]any{"data": ids})
		return z, true
	}
	var v struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
			Finish string `json:"finish_reason"`
		} `json:"choices"`
	}
	if json.Unmarshal(data, &v) != nil || len(v.Choices) < 1 {
		return nil, false
	}
	c := v.Choices[0]
	if strings.Contains(c.Message.Content, key) {
		return nil, false
	}
	if c.Finish != "stop" && c.Finish != "length" {
		c.Finish = "other"
	}
	v.Choices = v.Choices[:1]
	v.Choices[0] = c
	z, _ := json.Marshal(v)
	return z, true
}

func (g *gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	if r.Host != g.host || r.URL.IsAbs() || r.URL.ForceQuery || r.URL.RawQuery != "" || r.URL.RawPath != "" {
		fail(w, 400)
		return
	}
	if r.URL.Path == "/" || r.URL.Path == "/index.html" {
		if r.Method != "GET" && r.Method != "HEAD" {
			fail(w, 405)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", g.csp)
		if r.Method == "GET" {
			w.Write(g.page)
		}
		return
	}
	models := r.URL.Path == "/api/xmu/models"
	if !models && r.URL.Path != "/api/xmu/chat" {
		fail(w, 404)
		return
	}
	if r.Method != "POST" {
		fail(w, 405)
		return
	}
	if len(r.Header.Values("Origin")) != 1 || len(r.Header.Values("X-Luwen-Session")) != 1 || r.Header.Get("Origin") != g.origin || r.Header.Get("X-Luwen-Session") != g.ticket ||
		(r.Header.Get("Sec-Fetch-Site") != "" && r.Header.Get("Sec-Fetch-Site") != "same-origin") {
		fail(w, 403)
		return
	}
	auth := r.Header.Get("Authorization")
	if len(r.Header.Values("Authorization")) != 1 || len(auth) > 1031 || !apiKey.MatchString(auth) {
		fail(w, 401)
		return
	}
	if typ, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); typ != "application/json" {
		fail(w, 415)
		return
	}
	select {
	case g.slots <- struct{}{}:
		defer func() { <-g.slots }()
	default:
		fail(w, 503)
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, inputLimit))
	if err != nil {
		fail(w, 413)
		return
	}
	key := strings.TrimPrefix(auth, "Bearer ")
	dest, method := "chat/completions", "POST"
	var body io.Reader
	if models {
		if string(data) != "{}" {
			fail(w, 400)
			return
		}
		dest, method = "models", "GET"
	} else {
		clean, ok := bodyFor(data, key)
		if !ok {
			fail(w, 400)
			return
		}
		body = bytes.NewReader(clean)
	}
	req, err := http.NewRequestWithContext(r.Context(), method, upstream+dest, body)
	if err != nil {
		fail(w, 500)
		return
	}
	req.Header.Set("Authorization", auth)
	req.Header.Set("Accept", "application/json")
	if !models {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := g.client.Do(req)
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			fail(w, 504)
		} else {
			fail(w, 502)
		}
		return
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		switch res.StatusCode {
		case 400, 401, 402, 403, 404, 413, 422, 429, 503, 504:
			fail(w, res.StatusCode)
		default:
			fail(w, 502)
		}
		return
	}
	buf, err := io.ReadAll(io.LimitReader(res.Body, outputLimit+1))
	if err != nil || len(buf) > outputLimit {
		fail(w, 502)
		return
	}
	result, ok := reply(buf, models, key)
	if !ok {
		fail(w, 502)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(result)
}

// Reopening a running copy must never send the user to an unrelated loopback app.
func runningCopy(g *gateway) bool {
	c := &http.Client{Transport: g.client.Transport, Timeout: 2 * time.Second, CheckRedirect: g.client.CheckRedirect}
	res, err := c.Get(home + "/")
	if err != nil {
		return false
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK || res.Header.Get("Content-Security-Policy") != g.csp {
		return false
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, int64(len(g.page))+1))
	if err != nil || len(body) != len(g.page) {
		return false
	}
	offset := bytes.Index(g.page, []byte(g.ticket))
	return offset >= 0 && bytes.Equal(body[:offset], g.page[:offset]) && bytes.Equal(body[offset+len(g.ticket):], g.page[offset+len(g.ticket):])
}

func openBrowser() {
	switch runtime.GOOS {
	case "windows":
		exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", home).Start()
	case "darwin":
		exec.Command("open", home).Start()
	default:
		exec.Command("xdg-open", home).Start()
	}
}

func main() {
	origin := flag.String("origin", "", "校内 HTTPS 站点的完整源地址，不带路径")
	cert := flag.String("cert", "", "TLS 证书")
	key := flag.String("tls-key", "", "TLS 私钥")
	listen := flag.String("listen", "", "校内 HTTPS 监听地址")
	noOpen := flag.Bool("no-open", false, "不打开浏览器")
	flag.Parse()
	managed := *origin != "" || *listen != "" || *cert != "" || *key != ""
	if managed {
		if *listen == "" || *cert == "" || *key == "" || *origin == "" {
			fmt.Println("校内站点需同时配置 origin、listen、cert 和 tls-key。")
			os.Exit(1)
		}
	} else {
		*origin = home
		*listen = strings.TrimPrefix(home, "http://")
	}
	g, err := newGateway(*origin, managed)
	if err != nil {
		fmt.Println("无法载入鹭问，请核对站点配置。")
		os.Exit(1)
	}
	l, err := net.Listen("tcp", *listen)
	if err != nil {
		if !managed && !*noOpen && runningCopy(g) {
			openBrowser()
			return
		}
		fmt.Println("端口不可用。请检查是否已有鹭问正在运行。")
		os.Exit(1)
	}
	srv := http.Server{Handler: g, ReadHeaderTimeout: 8 * time.Second, ReadTimeout: 25 * time.Second,
		WriteTimeout: 260 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16384,
		ErrorLog: log.New(io.Discard, "", 0), TLSConfig: &tls.Config{MinVersion: tls.VersionTLS12}}
	if managed {
		err = srv.ServeTLS(l, *cert, *key)
	} else {
		fmt.Println("鹭问  " + home + "\n请保持此窗口开启。用完按 Ctrl+C 或关闭窗口。")
		if !*noOpen {
			openBrowser()
		}
		err = srv.Serve(l)
	}
	if err != nil && err != http.ErrServerClosed {
		fmt.Println("服务未能启动，请检查证书或监听地址。")
		os.Exit(1)
	}
}
