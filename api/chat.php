<?php

declare(strict_types=1);

/**
 * MindDesk AI Assistant endpoint (PHP 8.x on Vercel Serverless Functions).
 *
 * Required environment variables in Vercel:
 *   APP_PASSCODE        - passcode entered in the browser before chatting
 *   ANTHROPIC_API_KEY   - Anthropic API key
 * Optional:
 *   ANTHROPIC_MODEL     - defaults to claude-haiku-4-5
 */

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

$passcode = (string) (getenv('APP_PASSCODE') ?: '');
$apiKey = (string) (getenv('ANTHROPIC_API_KEY') ?: '');
$model = (string) (getenv('ANTHROPIC_MODEL') ?: 'claude-haiku-4-5');

$provided = isset($body['code']) && is_string($body['code']) ? $body['code'] : '';
if ($passcode === '' || !hash_equals($passcode, $provided)) {
    respond(401, ['error' => 'Unauthorized']);
}

if ($apiKey === '') {
    respond(503, ['error' => 'Anthropic API key is not configured']);
}

$messages = isset($body['messages']) && is_array($body['messages'])
    ? array_values(array_filter($body['messages'], static fn ($m): bool => is_array($m)))
    : [];
$context = isset($body['context']) && is_string($body['context'])
    ? substr($body['context'], 0, 100000)
    : '';

$system = 'You are a study assistant.' . ($context !== '' ? "\nUse this slide text:\n" . $context : '');

$payload = [
    'model' => $model,
    'max_tokens' => 2000,
    'system' => $system,
    'messages' => $messages,
];

$ch = curl_init('https://api.anthropic.com/v1/messages');
if ($ch === false) {
    respond(502, ['error' => 'HTTP client unavailable']);
}

curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'x-api-key: ' . $apiKey,
        'anthropic-version: 2023-06-01',
    ],
    CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
    CURLOPT_TIMEOUT => 60,
    CURLOPT_CONNECTTIMEOUT => 10,
]);

$response = curl_exec($ch);
$status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if (!is_string($response) || $status >= 400) {
    respond(502, ['error' => 'Upstream assistant request failed']);
}

$data = json_decode($response, true);
$answer = '';
if (is_array($data) && isset($data['content']) && is_array($data['content'])) {
    foreach ($data['content'] as $block) {
        if (is_array($block) && ($block['type'] ?? null) === 'text') {
            $answer .= (string) ($block['text'] ?? '');
        }
    }
}

respond(200, ['answer' => $answer]);
