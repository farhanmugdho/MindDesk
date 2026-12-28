<?php

declare(strict_types=1);

/**
 * Spotify track/playlist metadata endpoint (PHP 8.x on Vercel Serverless Functions).
 *
 * Returns the title, artist (when available), and cover art for a Spotify link so the
 * mini player can show what is playing. Uses Spotify's public oEmbed + embed page;
 * no API key or login required.
 *
 *   GET /api/spotify.php?url=https://open.spotify.com/track/...
 *   GET /api/spotify.php?uri=spotify:track:...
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

function fetchUrl(string $url): ?string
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
        CURLOPT_HTTPHEADER => [
            'Accept: application/json, text/html;q=0.9, */*;q=0.8',
            'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
        ],
    ]);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    if (!is_string($body) || $status >= 400 || $body === '') {
        return null;
    }
    return $body;
}

$raw = isset($_GET['url']) && is_string($_GET['url']) ? trim($_GET['url']) : '';
if ($raw === '' && isset($_GET['uri']) && is_string($_GET['uri'])) {
    $uri = trim($_GET['uri']);
    if (preg_match('/^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]+)$/i', $uri, $um)) {
        $raw = 'https://open.spotify.com/' . strtolower($um[1]) . '/' . $um[2];
    }
}
if ($raw === '') {
    respond(400, ['error' => 'Missing Spotify URL']);
}
if (!preg_match('~^(?:https?://)?(?:open\.)?spotify\.com/(?:intl-[a-z-]+/)?(?:embed/)?(track|album|playlist|artist|episode|show)/([A-Za-z0-9]+)~i', $raw, $m)) {
    respond(400, ['error' => 'Unsupported Spotify URL']);
}

$type = strtolower($m[1]);
$id = $m[2];
$canonical = 'https://open.spotify.com/' . $type . '/' . $id;

$title = '';
$art = '';
$oembedRaw = fetchUrl('https://open.spotify.com/oembed?url=' . rawurlencode($canonical));
if ($oembedRaw !== null) {
    $oembed = json_decode($oembedRaw, true);
    if (is_array($oembed)) {
        if (isset($oembed['title']) && is_string($oembed['title'])) {
            $title = trim($oembed['title']);
        }
        if (isset($oembed['thumbnail_url']) && is_string($oembed['thumbnail_url'])) {
            $art = trim($oembed['thumbnail_url']);
        }
    }
}

// The embed page's <title> looks like "Track Name - Artist | Spotify".
$artist = '';
if (in_array($type, ['track', 'album', 'episode'], true)) {
    $embedHtml = fetchUrl('https://open.spotify.com/embed/' . $type . '/' . $id);
    if ($embedHtml !== null && preg_match('/<title[^>]*>(.*?)<\/title>/is', $embedHtml, $tm)) {
        $embedTitle = html_entity_decode(trim($tm[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $embedTitle = preg_replace('/\s*\|\s*Spotify\s*$/i', '', $embedTitle) ?? $embedTitle;
        if ($title !== '' && str_starts_with($embedTitle, $title . ' - ')) {
            $artist = trim(substr($embedTitle, strlen($title) + 3));
        }
    }
}

if ($title === '' && $artist === '') {
    respond(502, ['error' => 'Could not load Spotify details']);
}

respond(200, [
    'title' => $title,
    'artist' => $artist,
    'art' => $art,
    'kind' => $type,
    'url' => $canonical,
]);
