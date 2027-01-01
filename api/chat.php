<?php

declare(strict_types=1);

/**
 * MindDesk AI Assistant endpoint (PHP 8.x on Vercel Serverless Functions).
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

$messages = isset($body['messages']) && is_array($body['messages'])
    ? array_values(array_filter($body['messages'], static fn ($m): bool => is_array($m)))
    : [];
$context = isset($body['context']) && is_string($body['context'])
    ? substr($body['context'], 0, 100000)
    : '';

$clean = [];
foreach ($messages as $m) {
    $role = ($m['role'] ?? '') === 'assistant' ? 'assistant' : 'user';
    $text = isset($m['content']) && is_string($m['content']) ? trim($m['content']) : '';
    if ($text !== '') {
        $clean[] = ['role' => $role, 'content' => substr($text, 0, 8000)];
    }
}
$clean = array_slice($clean, -9);
if ($clean === []) {
    respond(400, ['error' => 'No messages provided']);
}

$system = "You are MindDesk, a calm and helpful study assistant. Summarize, explain, and answer questions about the uploaded PDF or study material according to the user's prompts. Be clear, accurate, and well structured. If something is not in the document, say so."
    . ($context !== '' ? "\n\nUploaded document text:\n" . $context : '');

$chat = [['role' => 'system', 'content' => $system], ...$clean];

$endpoints = [
    'https://text.pollinations.ai/openai',
    'https://api.pollinations.ai/v1/chat/completions',
];

$lastError = 'Assistant unavailable';
foreach ($endpoints as $url) {
    $ch = curl_init($url);
    if ($ch === false) {
        continue;
    }
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Accept: application/json',
        ],
        CURLOPT_POSTFIELDS => json_encode([
            'model' => 'openai',
            'messages' => $chat,
            'temperature' => 0.4,
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_TIMEOUT => 45,
        CURLOPT_CONNECTTIMEOUT => 10,
    ]);
    $response = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    if (!is_string($response) || $status >= 400) {
        $lastError = 'Assistant unavailable';
        continue;
    }
    $data = json_decode($response, true);
    $answer = '';
    if (is_array($data)) {
        $content = $data['choices'][0]['message']['content'] ?? null;
        if (is_string($content)) {
            $answer = $content;
        } elseif (is_array($content)) {
            foreach ($content as $part) {
                if (is_array($part) && isset($part['text']) && is_string($part['text'])) {
                    $answer .= $part['text'];
                }
            }
        }
    }
    if (trim($answer) !== '') {
        respond(200, ['answer' => $answer]);
    }
}

respond(502, ['error' => $lastError]);