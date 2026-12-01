<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Accept');

function cinema_respond(int $status, array $body): void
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
    cinema_respond(405, ['error' => 'Method not allowed']);
}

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
    cinema_respond(500, ['error' => 'Supabase is not configured']);
}

function cinema_fetch_table(string $table, array $query, string $supabaseUrl, string $supabaseKey): array
{
    $url = $supabaseUrl . '/rest/v1/' . rawurlencode($table) . '?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986);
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
        throw new RuntimeException('Supabase catalog request failed');
    }
    $rows = json_decode($response, true);
    if (!is_array($rows)) {
        throw new RuntimeException('Supabase returned invalid JSON');
    }
    return $rows;
}

function cinema_fetch_rpc(string $function, string $supabaseUrl, string $supabaseKey): array
{
    $url = $supabaseUrl . '/rest/v1/rpc/' . rawurlencode($function);
    $context = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => "apikey: {$supabaseKey}\r\nContent-Type: application/json\r\nAccept: application/json\r\n",
            'content' => '{}',
            'timeout' => 10,
            'ignore_errors' => true,
        ],
    ]);
    $response = @file_get_contents($url, false, $context);
    $statusLine = $http_response_header[0] ?? '';
    if ($response === false || !preg_match('/\s2\d{2}\s/', $statusLine)) {
        throw new RuntimeException('Supabase seat-state request failed');
    }
    $result = json_decode($response, true);
    if (!is_array($result) || !is_array($result['states'] ?? null)) {
        throw new RuntimeException('Supabase returned invalid seat-state JSON');
    }
    return $result['states'];
}

try {
    $movies = cinema_fetch_table('movies', [
        'select' => 'id,title,synopsis_uk,original_title,release_year,director,duration_minutes,genres_uk,cast_uk,official_url,format_label,age_rating,release_status,poster_path,hero_path,trailer_video_id,trailer_clip_start_seconds,sort_order',
        'is_active' => 'eq.true',
        'order' => 'sort_order.asc',
    ], $supabaseUrl, $supabaseKey);
    $showtimes = cinema_fetch_table('movie_showtimes', [
        'select' => 'id,movie_id,showtime_key,starts_at,price_uah,hall_number,sort_order',
        'is_active' => 'eq.true',
        'order' => 'sort_order.asc',
    ], $supabaseUrl, $supabaseKey);
    $seatLayout = cinema_fetch_table('seat_layout', [
        'select' => 'seat_id,row_number,seat_number,seat_type,display_label',
        'order' => 'row_number.asc,seat_number.asc',
    ], $supabaseUrl, $supabaseKey);
    $seatStates = cinema_fetch_rpc('get_today_seat_states', $supabaseUrl, $supabaseKey);

    $seatIdsByShowtime = [];
    foreach ($seatStates as $seat) {
        if (!empty($seat['is_available'])) {
            $seatIdsByShowtime[$seat['showtime_id']][] = $seat['seat_id'];
        }
    }
    $showtimesByMovie = [];
    foreach ($showtimes as $showtime) {
        $showtime['available_seat_ids'] = $seatIdsByShowtime[$showtime['id']] ?? [];
        $showtime['available_count'] = count($showtime['available_seat_ids']);
        $showtimesByMovie[$showtime['movie_id']][] = $showtime;
    }

    $storageBase = $supabaseUrl . '/storage/v1/object/public/movie-media/';
    foreach ($movies as &$movie) {
        $movie['poster_url'] = $storageBase . implode('/', array_map('rawurlencode', explode('/', $movie['poster_path'])));
        $movie['hero_url'] = $storageBase . implode('/', array_map('rawurlencode', explode('/', $movie['hero_path'])));
        $movie['showtimes'] = $showtimesByMovie[$movie['id']] ?? [];
        $evening = null;
        foreach ($movie['showtimes'] as $showtime) {
            if ($showtime['showtime_key'] === 'evening') {
                $evening = $showtime;
                break;
            }
        }
        $movie['evening_showtime'] = $evening;
        $movie['available_count'] = $evening['available_count'] ?? 0;
    }
    unset($movie);

    cinema_respond(200, [
        'data' => [
            'movies' => $movies,
            'seat_layout' => $seatLayout,
        ],
        'count' => count($movies),
    ]);
} catch (Throwable $error) {
    cinema_respond(502, ['error' => 'Could not load cinema data']);
}
