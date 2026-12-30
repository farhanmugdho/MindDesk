<?php

declare(strict_types=1);

/**
 * Free music search endpoint (PHP 8.x on Vercel Serverless Functions).
 *
 * Returns song/video results for a query so MindDesk can show an in-app result
 * list and play the selection in a YouTube embed player. No API key or login
 * is required, which keeps search and playback working for free accounts.
 *
 *   GET /api/music-search.php?q=hum+tum
 */

ini_set('display_errors', '0');

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

function respond(int $status, array $payload): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fetchSearchHtml(string $url): ?string
{
    $ch = curl_init($url);
    if ($ch === false) {
        return null;
    }
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 3,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_ENCODING => '',
        CURLOPT_COOKIE => 'CONSENT=YES+1',
        CURLOPT_HTTPHEADER => [
            'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language: en-US,en;q=0.9',
        ],
        CURLOPT_USERAGENT => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
    ]);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    if (!is_string($body) || $status >= 400 || $body === '') {
        return null;
    }
    return $body;
}

function textOf(mixed $node): string
{
    if (!is_array($node)) {
        return '';
    }
    if (isset($node['simpleText']) && is_string($node['simpleText'])) {
        return trim($node['simpleText']);
    }
    if (isset($node['runs']) && is_array($node['runs'])) {
        $out = '';
        foreach ($node['runs'] as $run) {
            if (is_array($run) && isset($run['text']) && is_string($run['text'])) {
                $out .= $run['text'];
            }
        }
        return trim($out);
    }
    return '';
}

function durationSeconds(string $duration): int
{
    $parts = explode(':', $duration);
    if (count($parts) === 2) {
        return ((int) $parts[0]) * 60 + (int) $parts[1];
    }
    if (count($parts) === 3) {
        return ((int) $parts[0]) * 3600 + ((int) $parts[1]) * 60 + (int) $parts[2];
    }
    return 0;
}

$q = isset($_GET['q']) && is_string($_GET['q']) ? trim($_GET['q']) : '';
if ($q === '') {
    respond(400, ['error' => 'Missing search query']);
}
if (strlen($q) > 120) {
    $q = substr($q, 0, 120);
}

$url = 'https://www.youtube.com/results?search_query=' . rawurlencode($q) . '&hl=en&gl=US';
$html = fetchSearchHtml($url);
if ($html === null) {
    respond(502, ['error' => 'Could not reach the music search service']);
}

$matched = preg_match('/var ytInitialData = (\{.*?\});<\/script>/s', $html, $m)
    || preg_match('/ytInitialData"\]\s*=\s*(\{.*?\});<\/script>/s', $html, $m);
if (!$matched) {
    respond(502, ['error' => 'Could not read search results']);
}

$data = json_decode($m[1], true);
if (!is_array($data)) {
    respond(502, ['error' => 'Could not read search results']);
}

$results = [];
$seen = [];
$limit = 15;

$walk = function (mixed $node) use (&$walk, &$results, &$seen, $limit): void {
    if (!is_array($node) || count($results) >= $limit) {
        return;
    }

    if (isset($node['videoRenderer']) && is_array($node['videoRenderer'])) {
        $v = $node['videoRenderer'];
        $id = isset($v['videoId']) && is_string($v['videoId']) ? $v['videoId'] : '';
        $duration = textOf($v['lengthText'] ?? null);
        $title = textOf($v['title'] ?? null);

        if (
            $id !== ''
            && preg_match('/^[A-Za-z0-9_-]{11}$/', $id)
            && $title !== ''
            && $duration !== ''
            && !isset($seen[$id])
        ) {
            // Skip very short clips / Shorts so results feel like a song list.
            $seconds = durationSeconds($duration);
            $isShort = $seconds > 0 && $seconds < 45;
            if (!$isShort && !str_contains(strtolower($title), '#shorts')) {
                $seen[$id] = true;
                $channel = textOf($v['ownerText'] ?? null);
                if ($channel === '') {
                    $channel = textOf($v['longBylineText'] ?? null);
                }
                $thumb = '';
                if (isset($v['thumbnail']['thumbnails']) && is_array($v['thumbnail']['thumbnails'])) {
                    $thumbs = $v['thumbnail']['thumbnails'];
                    $last = end($thumbs);
                    if (is_array($last) && isset($last['url']) && is_string($last['url'])) {
                        $thumb = $last['url'];
                    }
                }
                $results[] = [
                    'id' => $id,
                    'title' => $title,
                    'channel' => $channel,
                    'duration' => $duration,
                    'thumb' => $thumb !== '' ? $thumb : 'https://i.ytimg.com/vi/' . $id . '/mqdefault.jpg',
                ];
            }
        }
    }

    foreach ($node as $child) {
        if (is_array($child)) {
            $walk($child);
            if (count($results) >= $limit) {
                return;
            }
        }
    }
};

$walk($data);

if (count($results) === 0) {
    respond(502, ['error' => 'No playable results found']);
}

respond(200, [
    'query' => $q,
    'results' => $results,
]);
