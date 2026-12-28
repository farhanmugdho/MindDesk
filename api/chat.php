<?php

declare(strict_types=1);

/**
 * MindDesk AI Assistant endpoint (PHP 8.x on Vercel Serverless Functions).
 *
 * Uses Google Gemini's free tier — no paid API key required.
 *
 * Environment variable in Vercel:
 *   GEMINI_API_KEY   - free key from https://aistudio.google.com/apikey
 * Optional:
 *   GEMINI_MODEL     - defaults to gemini-3.8-flash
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
if (!is_array($body)) {
    $body = [];
}

$apiKey = (string) (getenv('GEMINI_API_KEY') ?: '');
$model = (string) (getenv('GEMINI_MODEL') ?: 'gemini-3.8-flash');

if ($apiKey === '') {
    respond(503, ['error' => 'GEMINI_API_KEY is not configured']);
}

$messages = isset($body['messages']) && is_array($body['messages'])
    ? array_values(array_filter($body['messages'], static fn ($m): bool => is_array($m)))
    : [];
$context = isset($body['context']) && is_string($body['context'])
    ? substr($body['context'], 0, 100000)
    : '';

$contents = [];
foreach ($messages as $m) {
    $role = ($m['role'] ?? '') === 'assistant' ? 'model' : 'user';
    $text = isset($m['content']) && is_string($m['content']) ? trim($m['content']) : '';
    if ($text !== '') {
        $contents[] = ['role' => $role, 'parts' => [['text' => $text]]];
    }
}
if ($contents === []) {
    respond(400, ['error' => 'No messages provided']);
}

$system = "You are MindDesk, a calm and helpful study assistant. Summarize, explain, and answer questions about the uploaded PDF or study material according to the user's prompts. Be clear, accurate, and well structured. If something is not in the document, say so."
    . ($context !== '' ? "\n\nUploaded document text:\n" . $context : '');

$payload = [
    'system_instruction' => ['parts' => [['text' => $system]]],
    'contents' => $contents,
    'generationConfig' => ['maxOutputTokens' => 2048],
];

$url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent';
$ch = curl_init($url);
if ($ch === false) {
    respond(502, ['error' => 'HTTP client unavailable']);
}

curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'x-goog-api-key: ' . $apiKey,
    ],
    CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
    CURLOPT_TIMEOUT => 60,
    CURLOPT_CONNECTTIMEOUT => 10,
]);

$response = curl_exec($ch);
$status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);

$data = is_string($response) ? json_decode($response, true) : null;

if (!is_string($response) || $status >= 400) {
    $detail = is_array($data) && isset($data['error']['message']) && is_string($data['error']['message'])
        ? substr($data['error']['message'], 0, 300)
        : 'Upstream assistant request failed';
    respond(502, ['error' => $detail]);
}

$answer = '';
if (is_array($data) && isset($data['candidates']) && is_array($data['candidates'])) {
    foreach ($data['candidates'] as $candidate) {
        if (!is_array($candidate) || !isset($candidate['content']['parts']) || !is_array($candidate['content']['parts'])) {
            continue;
        }
        foreach ($candidate['content']['parts'] as $part) {
            if (is_array($part) && isset($part['text']) && is_string($part['text'])) {
                $answer .= $part['text'];
            }
        }
    }
}

respond(200, ['answer' => $answer]);
