<?php

declare(strict_types=1);

/**
 * MindDesk AI Assistant endpoint (PHP 8.x on Vercel Serverless Functions).
 *
 * Optional env vars (uses the same model families as GPT/Claude when provided):
 *   OPENAI_API_KEY    + OPENAI_MODEL (default: gpt-4o-mini)
 *   ANTHROPIC_API_KEY + ANTHROPIC_MODEL (default: claude-3-5-sonnet-latest)
 * If none are set, falls back to a free public chat endpoint so the assistant still works.
 */

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');

function respond(int $status, array $payload): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    respond(405, ['error' => 'Method not allowed']);
}

$raw = file_get_contents('php://input');
$body = is_string($raw) ? json_decode($raw, true) : null;
if (!is_array($body)) $body = [];

$messages = isset($body['messages']) && is_array($body['messages'])
    ? array_values(array_filter($body['messages'], static fn ($m): bool => is_array($m)))
    : [];
$context = isset($body['context']) && is_string($body['context']) ? substr($body['context'], 0, 120000) : '';

$clean = [];
foreach ($messages as $m) {
    $role = ($m['role'] ?? '') === 'assistant' ? 'assistant' : 'user';
    $text = isset($m['content']) && is_string($m['content']) ? trim($m['content']) : '';
    if ($text !== '') $clean[] = ['role' => $role, 'content' => substr($text, 0, 8000)];
}
$clean = array_slice($clean, -12);
if ($clean === []) respond(400, ['error' => 'No messages provided']);

$system = "You are MindDesk, an advanced, calm study assistant. Your job: summarize PDFs clearly, explain hard ideas in simple language, answer questions using the provided document, and help the user study. When summarizing: give a short overview, key points, and a simple explanation. Be accurate, structured, and practical. If the answer is not in the document, say so clearly. Write in a friendly but clear style."
    . ($context !== '' ? "\n\nUploaded document text:\n" . $context : '');

function post_json(string $url, array $headers, array $payload, int $timeout = 60): array
{
    $ch = curl_init($url);
    if ($ch === false) return [0, null, 'HTTP client unavailable'];
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 10,
    ]);
    $response = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    $data = is_string($response) ? json_decode($response, true) : null;
    return [$status, is_array($data) ? $data : null, is_string($response) ? $response : $err];
}

// 1) OpenAI (GPT) - same family ChatGPT uses, when key is configured.
$openaiKey = (string) (getenv('OPENAI_API_KEY') ?: '');
if ($openaiKey !== '') {
    $model = (string) (getenv('OPENAI_MODEL') ?: 'gpt-4o-mini');
    [$status, $data, $rawResp] = post_json('https://api.openai.com/v1/chat/completions', [
        'Content-Type: application/json',
        'Authorization: Bearer ' . $openaiKey,
    ], [
        'model' => $model,
        'messages' => array_merge([['role' => 'system', 'content' => $system]], $clean),
        'temperature' => 0.3,
    ]);
    if ($status >= 200 && $status < 300 && is_array($data)) {
        $content = $data['choices'][0]['message']['content'] ?? null;
        $answer = is_string($content) ? $content : '';
        if (is_array($content)) {
            $answer = '';
            foreach ($content as $part) { if (is_array($part) && is_string($part['text'] ?? null)) $answer .= $part['text']; }
        }
        if (trim($answer) !== '') respond(200, ['answer' => $answer, 'provider' => 'openai']);
    }
}

// 2) Anthropic (Claude) - same family Claude uses, when key is configured.
$anthropicKey = (string) (getenv('ANTHROPIC_API_KEY') ?: '');
if ($anthropicKey !== '') {
    $model = (string) (getenv('ANTHROPIC_MODEL') ?: 'claude-3-5-sonnet-latest');
    $anthropicMessages = [];
    foreach ($clean as $m) $anthropicMessages[] = ['role' => $m['role'], 'content' => $m['content']];
    [$status, $data] = post_json('https://api.anthropic.com/v1/messages', [
        'Content-Type: application/json',
        'x-api-key: ' . $anthropicKey,
        'anthropic-version: 2023-06-01',
    ], [
        'model' => $model,
        'max_tokens' => 2048,
        'system' => $system,
        'messages' => $anthropicMessages,
        'temperature' => 0.3,
    ]);
    if ($status >= 200 && $status < 300 && is_array($data)) {
        $answer = '';
        foreach (($data['content'] ?? []) as $part) {
            if (is_array($part) && ($part['type'] ?? '') === 'text' && is_string($part['text'] ?? null)) $answer .= $part['text'];
        }
        if (trim($answer) !== '') respond(200, ['answer' => $answer, 'provider' => 'anthropic']);
    }
}

// 3) Free fallback (no API key needed) so the assistant works out of the box.
$chat = array_merge([['role' => 'system', 'content' => $system]], $clean);
foreach (['https://text.pollinations.ai/openai'] as $url) {
    [$status, $data] = post_json($url, [
        'Content-Type: application/json',
        'Accept: application/json',
    ], [
        'model' => 'openai-fast',
        'messages' => $chat,
        'temperature' => 0.3,
    ], 45);
    if ($status >= 200 && $status < 300 && is_array($data)) {
        $content = $data['choices'][0]['message']['content'] ?? null;
        $answer = is_string($content) ? $content : '';
        if (is_array($content)) {
            $answer = '';
            foreach ($content as $part) { if (is_array($part) && is_string($part['text'] ?? null)) $answer .= $part['text']; }
        }
        if (trim($answer) !== '') respond(200, ['answer' => $answer, 'provider' => 'free']);
    }
}

respond(502, ['error' => 'Assistant unavailable']);
