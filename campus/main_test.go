package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const demo = "temporary-example-value"
const prompt = `{"model":"local","messages":[{"role":"system","content":"design"},{"role":"user","content":"study"}],"max_tokens":12288}`

type mockTransport func(*http.Request) (*http.Response, error)

func (f mockTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func mock(n int, body string) *http.Response {
	return &http.Response{StatusCode: n, Header: http.Header{"Location": []string{"https://example.org/"}, "Set-Cookie": []string{"secret=upstream"}}, Body: io.NopCloser(strings.NewReader(body))}
}
func clientRequest(g *gateway, p, body string) *http.Request {
	r := httptest.NewRequest("POST", p, strings.NewReader(body))
	r.Host = g.host
	r.Header.Set("Origin", g.origin)
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	r.Header.Set("X-Luwen-Session", g.ticket)
	r.Header.Set("Authorization", "Bearer "+demo)
	r.Header.Set("Content-Type", "application/json; charset=utf-8")
	r.Header.Set("Cookie", "unused=1")
	return r
}
func sendReq(t *testing.T, g *gateway, r *http.Request, n int) string {
	t.Helper()
	w := httptest.NewRecorder()
	g.ServeHTTP(w, r)
	if w.Code != n {
		t.Fatalf("status %v, want %v", w.Code, n)
	}
	if w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Set-Cookie") != "" || w.Header().Get("Location") != "" || w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("unexpected response header")
	}
	if strings.Contains(w.Body.String(), demo) || n >= 400 && w.Body.String() != "{}" {
		t.Fatal("unexpected response payload")
	}
	return w.Body.String()
}
func mustGateway(t *testing.T) *gateway {
	g, e := newGateway(home, false)
	if e != nil {
		t.Fatal(e)
	}
	g.client.Transport = mockTransport(func(*http.Request) (*http.Response, error) { t.Fatal("unexpected upstream call"); return nil, nil })
	return g
}
func TestOriginAndDocument(t *testing.T) {
	for _, s := range []string{"http://campus.example", "https://a:b@campus.example", "https://campus.example/path", "https://campus.example/#x", "https://campus.example?q=1", "https://"} {
		if _, e := newGateway(s, true); e == nil {
			t.Fatal("bad managed origin allowed")
		}
	}
	if _, e := newGateway("http://0.0.0.0:19217", false); e == nil {
		t.Fatal("not loopback")
	}
	for _, managed := range []bool{true, false} {
		origin := home
		if managed {
			origin = "https://campus.example"
		}
		g, e := newGateway(origin, managed)
		if e != nil {
			t.Fatal(e)
		}
		r := httptest.NewRequest("GET", "/", nil)
		r.Host = g.host
		body := sendReq(t, g, r, 200)
		if len(g.ticket) != 43 || !strings.Contains(body, g.ticket) || strings.Contains(body, `name="luwen-xmu" content="personal"`) == managed {
			t.Fatal("page configuration mismatch")
		}
		payload := g.page[bytes.LastIndex(g.page, []byte("<script>"))+8 : bytes.LastIndex(g.page, []byte("</script>"))]
		hash := sha256.Sum256(payload)
		if !strings.Contains(g.csp, "script-src 'sha256-"+base64.StdEncoding.EncodeToString(hash[:])+"'") {
			t.Fatal("script CSP mismatch")
		}
	}
}
func TestOnlySameOrigin(t *testing.T) {
	g := mustGateway(t)
	for _, c := range []struct {
		code  int
		alter func(*http.Request)
	}{
		{403, func(r *http.Request) { r.Header.Del("Origin") }},
		{403, func(r *http.Request) { r.Header.Set("Origin", "https://example.org") }},
		{403, func(r *http.Request) { r.Header.Add("Origin", home) }},
		{403, func(r *http.Request) { r.Header.Set("Sec-Fetch-Site", "cross-site") }},
		{403, func(r *http.Request) { r.Header.Del("X-Luwen-Session") }},
		{403, func(r *http.Request) { r.Header.Set("X-Luwen-Session", "not-this-session") }},
		{401, func(r *http.Request) { r.Header.Add("Authorization", "Bearer second") }},
		{401, func(r *http.Request) { r.Header.Del("Authorization") }},
		{405, func(r *http.Request) { r.Method = "OPTIONS" }},
		{405, func(r *http.Request) { r.Method = "GET" }},
		{415, func(r *http.Request) { r.Header.Set("Content-Type", "text/plain") }},
		{400, func(r *http.Request) { r.Host = "example.org" }},
		{400, func(r *http.Request) { r.URL.RawQuery = "q=example" }},
		{404, func(r *http.Request) { r.URL.Path = "/api/anything" }},
	} {
		r := clientRequest(g, "/api/xmu/chat", prompt)
		c.alter(r)
		sendReq(t, g, r, c.code)
	}
	for _, data := range []string{"null", prompt + prompt, strings.Replace(prompt, "study", demo, 1), strings.Replace(prompt, "12288", "50000", 1),
		strings.Replace(prompt, "system", "user", 1), prompt[:len(prompt)-1] + `,"url":"https://example.org"}`,
		prompt[:len(prompt)-1] + `,"thinking_budget":1000000}`} {
		sendReq(t, g, clientRequest(g, "/api/xmu/chat", data), 400)
	}
	sendReq(t, g, clientRequest(g, "/api/xmu/chat", strings.Repeat("a", inputLimit+1)), 413)
	sendReq(t, g, clientRequest(g, "/api/xmu/models", prompt), 400)
	for i := 0; i < cap(g.slots); i++ {
		g.slots <- struct{}{}
	}
	sendReq(t, g, clientRequest(g, "/api/xmu/chat", prompt), 503)
}
func TestMinimalForwarding(t *testing.T) {
	g := mustGateway(t)
	g.client.Transport = mockTransport(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("Cookie") != "" || r.Header.Get("X-Luwen-Session") != "" || r.Header.Get("Origin") != "" || r.Header.Get("Authorization") != "Bearer "+demo {
			t.Fatal("leaking headers")
		}
		switch r.URL.String() {
		case upstream + "models":
			if r.Method != "GET" {
				t.Fatal("models verb")
			}
			return mock(200, `{"data":[{"id":"local","owner":"other"},{"id":"bad value"},{"id":"`+demo+`"}]}`), nil
		case upstream + "chat/completions":
			if r.Method != "POST" {
				t.Fatal("chat verb")
			}
			return mock(200, `{"account":"not-needed","choices":[{"finish_reason":"stop","message":{"content":"ok","reasoning_content":"hidden"}}]}`), nil
		}
		t.Fatal("unexpected target")
		return nil, nil
	})
	if got := sendReq(t, g, clientRequest(g, "/api/xmu/models", "{}"), 200); got != `{"data":[{"id":"local"}]}` {
		t.Fatal("models payload")
	}
	for _, extra := range []string{"", `,"thinking":{"type":"enabled"},"reasoning_effort":"max"`, `,"thinking":{"type":"disabled"}`, `,"enable_thinking":true,"thinking_budget":4096`} {
		got := sendReq(t, g, clientRequest(g, "/api/xmu/chat", prompt[:len(prompt)-1]+extra+"}"), 200)
		if got != `{"choices":[{"message":{"content":"ok"},"finish_reason":"stop"}]}` {
			t.Fatal("chat payload")
		}
	}
}
func TestUpstreamErrors(t *testing.T) {
	g := mustGateway(t)
	for _, c := range []struct {
		status, want int
		body         string
	}{
		{307, 502, "redirect"}, {401, 401, demo}, {429, 429, demo}, {200, 502, "invalid response"},
		{200, 502, strings.Repeat("x", outputLimit+1)}, {200, 502, `{"choices":[{"message":{"content":"` + demo + `"}}]}`},
	} {
		calls := 0
		g.client.Transport = mockTransport(func(*http.Request) (*http.Response, error) { calls++; return mock(c.status, c.body), nil })
		sendReq(t, g, clientRequest(g, "/api/xmu/chat", prompt), c.want)
		if calls != 1 {
			t.Fatal("unexpected retry or redirect")
		}
	}
	g.client.Transport = mockTransport(func(*http.Request) (*http.Response, error) { return nil, context.DeadlineExceeded })
	sendReq(t, g, clientRequest(g, "/api/xmu/chat", prompt), 504)
}
