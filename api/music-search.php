<?php

declare(strict_types=1);

/**
 * Free music search endpoint (PHP 8.x on Vercel Serverless Functions).
 *
 * Returns song results for a query so MindDesk can show an in-app result list
 * and play the selection in a YouTube embed player. No API key or login is
 * required, which keeps search and playback working for free accounts.
 *
 * Primary source is YouTube Music's public search page (song rows with album
 * art + artist). If that is unavailable it falls back to regular YouTube
 * search, which also lets long mixes and videos show up.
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
        CURLOPT_TIMEOUT => 8,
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

/**
 * Decode the JS single-quoted string literal used by YouTube Music's
 * inline `initialData.push(...)` bootstrap data.
 */
function decodeJsString(string $raw): string
{
    $out = '';
    $len = strlen($raw);
    $i = 0;
    while ($i < $len) {
        $ch = $raw[$i];
        if ($ch !== '\\') {
            $out .= $ch;
            $i++;
            continue;
        }
        $i++;
        if ($i >= $len) {
            break;
        }
        $esc = $raw[$i];
        $i++;

        if ($esc === 'x' && $i + 1 < $len) {
            $hex = substr($raw, $i, 2);
            if (ctype_xdigit($hex)) {
                $out .= chr((int) hexdec($hex));
                $i += 2;
                continue;
            }
        }

        if ($esc === 'u' && $i + 3 < $len) {
            $hex = substr($raw, $i, 4);
            if (ctype_xdigit($hex)) {
                $i += 4;
                $cp = (int) hexdec($hex);
                if ($cp >= 0xD800 && $cp <= 0xDBFF && $i + 5 < $len && $raw[$i] === '\\' && $raw[$i + 1] === 'u') {
                    $lowHex = substr($raw, $i + 2, 4);
                    if (ctype_xdigit($lowHex)) {
                        $low = (int) hexdec($lowHex);
                        if ($low >= 0xDC00 && $low <= 0xDFFF) {
                            $cp = 0x10000 + (($cp - 0xD800) << 10) + ($low - 0xDC00);
                            $i += 6;
                        }
                    }
                }
                $out .= html_entity_decode('&#' . $cp . ';', ENT_QUOTES | ENT_HTML5, 'UTF-8');
                continue;
            }
        }

        switch ($esc) {
            case 'n':
                $out .= "\n";
                break;
            case 'r':
                $out .= "\r";
                break;
            case 't':
                $out .= "\t";
                break;
            case 'b':
                $out .= "\x08";
                break;
            case 'f':
                $out .= "\x0c";
                break;
            case 'v':
                $out .= "\x0b";
                break;
            case '0':
                $out .= "\0";
                break;
            default:
                $out .= $esc;
                break;
        }
    }
    return $out;
}

/**
 * Parse YouTube Music search results (songs, videos, albums...).
 *
 * @return list<array{id:string,title:string,channel:string,duration:string,thumb:string}>
 */
function parseYtMusic(string $html, int $limit): array
{
    $marker = "path: '\\/search'";
    $pos = strpos($html, $marker);
    if ($pos === false) {
        return [];
    }
    $dataPos = strpos($html, "data: '", $pos);
    if ($dataPos === false) {
        return [];
    }
    $start = $dataPos + strlen("data: '");
    $end = strpos($html, "'});", $start);
    if ($end === false) {
        return [];
    }
    $raw = substr($html, $start, $end - $start);
    $data = json_decode(decodeJsString($raw), true);
    if (!is_array($data)) {
        return [];
    }

    $results = [];
    $seen = [];

    $walk = function (mixed $node) use (&$walk, &$results, &$seen, $limit): void {
        if (!is_array($node) || count($results) >= $limit) {
            return;
        }

        if (isset($node['musicResponsiveListItemRenderer']) && is_array($node['musicResponsiveListItemRenderer'])) {
            $v = $node['musicResponsiveListItemRenderer'];

            $id = '';
            if (isset($v['playlistItemData']['videoId']) && is_string($v['playlistItemData']['videoId'])) {
                $id = $v['playlistItemData']['videoId'];
            }
            if ($id === '') {
                $playId = $v['overlay']['musicItemThumbnailOverlayRenderer']['content']['musicPlayButtonRenderer']['playNavigationEndpoint']['watchEndpoint']['videoId'] ?? null;
                if (is_string($playId)) {
                    $id = $playId;
                }
            }
            if ($id === '') {
                $watchId = $v['navigationEndpoint']['watchEndpoint']['videoId'] ?? null;
                if (is_string($watchId)) {
                    $id = $watchId;
                }
            }

            $title = textOf($v['flexColumns'][0]['musicResponsiveListItemFlexColumnRenderer']['text'] ?? null);
            $subtitle = textOf($v['flexColumns'][1]['musicResponsiveListItemFlexColumnRenderer']['text'] ?? null);

            if (
                $id !== ''
                && preg_match('/^[A-Za-z0-9_-]{11}$/', $id)
                && $title !== ''
                && !isset($seen[$id])
            ) {
                $duration = '';
                $fixed = textOf($v['fixedColumns'][0]['musicResponsiveListItemFixedColumnRenderer']['text'] ?? null);
                if ($fixed !== '' && preg_match('/^\d{1,2}:\d{2}(?::\d{2})?$/', $fixed)) {
                    $duration = $fixed;
                }
                if ($duration === '' && preg_match('/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/', $subtitle, $dm)) {
                    $duration = $dm[1];
                }

                $thumb = '';
                $thumbs = $v['thumbnail']['musicThumbnailRenderer']['thumbnail']['thumbnails'] ?? null;
                if (is_array($thumbs) && count($thumbs) > 0) {
                    $last = end($thumbs);
                    if (is_array($last) && isset($last['url']) && is_string($last['url'])) {
                        $thumb = $last['url'];
                    }
                }

                $seen[$id] = true;
                $results[] = [
                    'id' => $id,
                    'title' => $title,
                    'channel' => $subtitle !== '' ? $subtitle : 'YouTube Music',
                    'duration' => $duration,
                    'thumb' => $thumb !== '' ? $thumb : 'https://i.ytimg.com/vi/' . $id . '/mqdefault.jpg',
                ];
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
    return $results;
}

/**
 * Parse regular YouTube search results as a fallback.
 *
 * @return list<array{id:string,title:string,channel:string,duration:string,thumb:string}>
 */
function parseYouTube(string $html, int $limit): array
{
    $matched = preg_match('/var ytInitialData = (\{.*?\});<\/script>/s', $html, $m)
        || preg_match('/ytInitialData"\]\s*=\s*(\{.*?\});<\/script>/s', $html, $m);
    if (!$matched) {
        return [];
    }
    $data = json_decode($m[1], true);
    if (!is_array($data)) {
        return [];
    }

    $results = [];
    $seen = [];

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
                    $thumbs = $v['thumbnail']['thumbnails'] ?? null;
                    if (is_array($thumbs) && count($thumbs) > 0) {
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
    return $results;
}

$q = isset($_GET['q']) && is_string($_GET['q']) ? trim($_GET['q']) : '';
if ($q === '') {
    respond(400, ['error' => 'Missing search query']);
}
if (strlen($q) > 120) {
    $q = substr($q, 0, 120);
}

$limit = 15;
$results = [];
$source = 'youtube-music';

$musicHtml = fetchSearchHtml('https://music.youtube.com/search?q=' . rawurlencode($q) . '&hl=en&gl=US');
if ($musicHtml !== null) {
    $results = parseYtMusic($musicHtml, $limit);
}

if (count($results) === 0) {
    $source = 'youtube';
    $ytHtml = fetchSearchHtml('https://www.youtube.com/results?search_query=' . rawurlencode($q) . '&hl=en&gl=US');
    if ($ytHtml !== null) {
        $results = parseYouTube($ytHtml, $limit);
    }
}

if (count($results) === 0) {
    respond(502, ['error' => 'Could not find playable songs right now']);
}

respond(200, [
    'query' => $q,
    'source' => $source,
    'results' => $results,
]);
