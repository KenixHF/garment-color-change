#!/usr/bin/env python3
"""API backend server with CORS for separate client/server ports."""

from __future__ import annotations

import json
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = 8000
CLIENT_ORIGIN = "http://127.0.0.1:3000"


class AppHandler(BaseHTTPRequestHandler):
    """Serve API endpoints only."""

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", CLIENT_ORIGIN)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.end_headers()

    def do_GET(self):
        if self.path == "/api/health":
            self.send_json({"status": "ok"})
            return

        self.send_error(HTTPStatus.NOT_FOUND, "API endpoint not found")

    def do_POST(self):
        if self.path == "/api/remove-background":
            # Placeholder endpoint for future server-side image processing.
            self.send_json(
                {
                    "status": "not_implemented",
                    "message": "Background removal currently runs in client-side JavaScript."
                },
                status=HTTPStatus.NOT_IMPLEMENTED
            )
            return

        self.send_error(HTTPStatus.NOT_FOUND, "API endpoint not found")

    def send_json(self, payload: dict, status: HTTPStatus = HTTPStatus.OK):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), AppHandler)
    print(f"Server running at http://{HOST}:{PORT}")
    print(f"CORS allowed origin: {CLIENT_ORIGIN}")
    server.serve_forever()
