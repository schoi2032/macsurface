import Foundation
import Network
import UniformTypeIdentifiers

/// Gives scene modules and assets an HTTP origin without exposing them to the network.
final class ScriptServer {
    private let queue = DispatchQueue(label: "MacSurface.SceneServer")
    private let listener: NWListener
    private let entry: URL
    private let root: URL
    private let token = UUID().uuidString

    init(entry: URL) throws {
        self.entry = entry
        root = entry.deletingLastPathComponent().resolvingSymlinksInPath()
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
        listener = try NWListener(using: parameters)
    }

    func start(_ completion: @escaping (Result<URL, Error>) -> Void) {
        listener.stateUpdateHandler = { [weak self] state in
            guard let self else { return }
            switch state {
            case .ready:
                guard let port = self.listener.port,
                      let url = URL(string: "http://127.0.0.1:\(port.rawValue)/\(self.token)/") else {
                    completion(.failure(URLError(.cannotConnectToHost)))
                    return
                }
                completion(.success(url))
            case .failed(let error):
                completion(.failure(error))
            default:
                break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            guard let self else { connection.cancel(); return }
            connection.start(queue: self.queue)
            self.receive(connection, previous: Data())
            self.queue.asyncAfter(deadline: .now() + 15) { [weak connection] in
                connection?.cancel()
            }
        }
        listener.start(queue: queue)
    }

    deinit { listener.cancel() }

    private func receive(_ connection: NWConnection, previous: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 16_384) { [weak self] data, _, done, error in
            guard let self, error == nil else { connection.cancel(); return }
            var request = previous
            if let data { request.append(data) }
            if let end = request.range(of: Data("\r\n\r\n".utf8)),
               let header = String(data: request[..<end.lowerBound], encoding: .utf8) {
                self.respond(to: header, on: connection)
            } else if done || request.count >= 32_768 {
                connection.cancel()
            } else {
                self.receive(connection, previous: request)
            }
        }
    }

    private func respond(to header: String, on connection: NWConnection) {
        let request = (header.components(separatedBy: "\r\n").first ?? "").split(separator: " ")
        let prefix = "/\(token)/"
        guard request.count == 3, request[0] == "GET",
              let port = listener.port,
              header.components(separatedBy: "\r\n").contains(where: {
                  $0.lowercased() == "host: 127.0.0.1:\(port.rawValue)"
              }),
              let target = request[1].split(separator: "?", maxSplits: 1).first,
              target.hasPrefix(prefix),
              let path = target.dropFirst(prefix.count).removingPercentEncoding else {
            send(Data(), type: "text/plain", status: "404 Not Found", on: connection)
            return
        }

        if path.isEmpty {
            var source = URLComponents()
            source.path = entry.lastPathComponent
            // JSON encoding keeps the filename out of the surrounding HTML markup.
            let url = "./" + (source.percentEncodedPath.addingPercentEncoding(withAllowedCharacters:
                .init(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~%")) ?? "")
            let literal = String(decoding: (try? JSONEncoder().encode(url)) ?? Data("\"\"".utf8), as: UTF8.self)
            let page = """
            <!doctype html>
            <html lang="en"><meta charset="utf-8">
            <meta name="viewport" content="width=device-width,initial-scale=1">
            <style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#101023}canvas{display:block}</style>
            <script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.183.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.183.0/examples/jsm/"}}</script>
            <script type="module">
              import * as THREE from 'three';
              window.THREE = THREE;
              const scene = await import(\(literal));
              if (typeof scene.default === 'function') await scene.default(THREE);
            </script>
            </html>
            """
            send(Data(page.utf8), type: "text/html; charset=utf-8", on: connection)
            return
        }

        let file = root.appendingPathComponent(path).resolvingSymlinksInPath().standardizedFileURL
        guard file.path.hasPrefix(root.path == "/" ? "/" : root.path + "/"),
              (try? file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true,
              let body = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            send(Data(), type: "text/plain", status: "404 Not Found", on: connection)
            return
        }
        let ext = file.pathExtension.lowercased()
        let mime: String
        switch ext {
        case "js", "mjs": mime = "text/javascript"
        case "wasm": mime = "application/wasm"
        default: mime = UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
        }
        send(body, type: mime, on: connection)
    }

    private func send(_ body: Data, type: String, status: String = "200 OK", on connection: NWConnection) {
        let headers = "HTTP/1.1 \(status)\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nConnection: close\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\n\r\n"
        connection.send(content: Data(headers.utf8), completion: .idempotent)
        connection.send(content: body, contentContext: .finalMessage, isComplete: true,
                        completion: .contentProcessed { _ in connection.cancel() })
    }
}
