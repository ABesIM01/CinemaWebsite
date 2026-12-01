<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: public, max-age=60');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Accept');

function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET, OPTIONS');
    respond(405, ['error' => 'Method not allowed']);
}

// PHP's built-in server does not load .env files, so read the local file when present.
$envFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . '.env';
if (is_readable($envFile)) {
    foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || strpos($line, '=') === false) {
            continue;
        }

        [$name, $value] = explode('=', $line, 2);
        $name = trim($name);
        $value = trim($value);
        if ($name !== '' && getenv($name) === false) {
            $lastCharacter = substr($value, -1);
            if (strlen($value) >= 2 && (($value[0] === '"' && $lastCharacter === '"') || ($value[0] === "'" && $lastCharacter === "'"))) {
                $value = substr($value, 1, -1);
            }
            putenv($name . '=' . $value);
        }
    }
}

$supabaseUrl = rtrim((string) getenv('SUPABASE_URL'), '/');
$supabaseKey = (string) (getenv('SUPABASE_PUBLISHABLE_KEY') ?: getenv('SUPABASE_ANON_KEY'));
if ($supabaseUrl === '' || $supabaseKey === '') {
    respond(500, ['error' => 'Supabase is not configured']);
}

$query = [
    'select' => 'id,name,description,category,price,currency,is_active,sort_order',
    'is_active' => 'eq.true',
    'order' => 'sort_order.asc,name.asc',
];

if (isset($_GET['category'])) {
    if (!is_string($_GET['category'])) {
        respond(400, ['error' => 'Invalid category']);
    }
    $category = trim($_GET['category']);
    if ($category === '') {
        respond(400, ['error' => 'Category cannot be empty']);
    }
    if (strlen($category) > 80) {
        respond(400, ['error' => 'Category is too long']);
    }
    $query['category'] = 'eq.' . $category;
}

$url = $supabaseUrl . '/rest/v1/products?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986);
$context = stream_context_create([
    'http' => [
        'method' => 'GET',
        'header' => "apikey: {$supabaseKey}\r\nAccept: application/json\r\n",
        'timeout' => 10,
        'ignore_errors' => true,
    ],
]);

$response = @file_get_contents($url, false, $context);
$statusLine = $http_response_header[0] ?? '';
if ($response === false || !preg_match('/\s2\d{2}\s/', $statusLine)) {
    respond(502, ['error' => 'Could not load the product catalog']);
}

$products = json_decode($response, true);
if (!is_array($products)) {
    respond(502, ['error' => 'Supabase returned an invalid response']);
}

respond(200, ['data' => $products, 'count' => count($products)]);
