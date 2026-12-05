import Foundation

struct StoreAppUpdate: Equatable {
    let storeVersion: String
    let appStoreURL: URL
    let webStoreURL: URL
}

enum StoreAppUpdateChecker {
    static let appID = "6807716530"
    static let bundleID = "com.themakeupstorewangkhei.twa"
    static let lookupURL = URL(string: "https://itunes.apple.com/lookup?id=6807716530&country=in")!
    static let appStoreURL = URL(string: "itms-apps://apps.apple.com/app/id6807716530")!
    static let webStoreURL = URL(string: "https://apps.apple.com/in/app/the-makeup-store/id6807716530")!

    private struct LookupResponse: Decodable {
        let results: [LookupEntry]
    }

    private struct LookupEntry: Decodable {
        let version: String?
        let trackId: Int?
        let bundleId: String?
    }

    static func parseVersionParts(_ raw: String) -> [Int]? {
        var trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.hasPrefix("v") || trimmed.hasPrefix("V") {
            trimmed.removeFirst()
        }
        guard !trimmed.isEmpty else { return nil }
        let segments = trimmed.split(separator: ".", omittingEmptySubsequences: false)
        var parts: [Int] = []
        parts.reserveCapacity(segments.count)
        for segment in segments {
            guard !segment.isEmpty, segment.allSatisfy({ $0.isASCII && $0.isNumber }), let value = Int(segment) else {
                return nil
            }
            parts.append(value)
        }
        return parts
    }

    static func isStoreVersionNewer(_ storeVersion: String, than currentVersion: String) -> Bool {
        guard let storeParts = parseVersionParts(storeVersion),
              let currentParts = parseVersionParts(currentVersion) else {
            return false
        }
        let count = max(storeParts.count, currentParts.count)
        for index in 0..<count {
            let storeValue = index < storeParts.count ? storeParts[index] : 0
            let currentValue = index < currentParts.count ? currentParts[index] : 0
            if storeValue != currentValue {
                return storeValue > currentValue
            }
        }
        return false
    }

    static func parseAvailableUpdate(from data: Data, currentVersion: String) -> StoreAppUpdate? {
        guard let decoded = try? JSONDecoder().decode(LookupResponse.self, from: data),
              let entry = decoded.results.first,
              let storeVersion = entry.version?.trimmingCharacters(in: .whitespacesAndNewlines),
              !storeVersion.isEmpty else {
            return nil
        }
        if let bundleId = entry.bundleId, bundleId != bundleID {
            return nil
        }
        if let trackId = entry.trackId, String(trackId) != appID {
            return nil
        }
        guard isStoreVersionNewer(storeVersion, than: currentVersion) else {
            return nil
        }
        return StoreAppUpdate(storeVersion: storeVersion, appStoreURL: appStoreURL, webStoreURL: webStoreURL)
    }

    @discardableResult
    static func fetchAvailableUpdate(
        currentVersion: String? = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String,
        completion: @escaping (StoreAppUpdate?) -> Void
    ) -> URLSessionDataTask? {
        guard let currentVersion, !currentVersion.isEmpty else {
            DispatchQueue.main.async { completion(nil) }
            return nil
        }
        let config = URLSessionConfiguration.ephemeral
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.urlCache = nil
        config.timeoutIntervalForRequest = 8
        config.timeoutIntervalForResource = 10
        let session = URLSession(configuration: config)
        let request = URLRequest(url: lookupURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        let task = session.dataTask(with: request) { data, response, error in
            defer { session.finishTasksAndInvalidate() }
            guard error == nil,
                  let http = response as? HTTPURLResponse,
                  http.statusCode == 200,
                  let data else {
                DispatchQueue.main.async { completion(nil) }
                return
            }
            let update = parseAvailableUpdate(from: data, currentVersion: currentVersion)
            DispatchQueue.main.async { completion(update) }
        }
        task.resume()
        return task
    }
}
