<?php
// Reverse proxy: forwards /api/* and /bot<token>/* to the local Node.js backend,
// starting the backend automatically if it is not running.
$BACKEND_DIR = '/home2/kelvin/chatboat-backend';
$NODE_BIN    = '/home2/kelvin/nodeapp/node-v22.14.0-linux-x64/bin/node';
$PORT        = 39281;

function cb_is_up(int $port): bool {
    $f = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.25);
    if ($f) {
        fclose($f);
        return true;
    }
    return false;
}

function cb_ensure_running(string $dir, string $node, int $port): bool {
    if (cb_is_up($port)) return true;
    $lockPath = $dir . '/start.lock';
    $lock = @fopen($lockPath, 'c');
    $gotLock = false;
    if ($lock) {
        $gotLock = @flock($lock, LOCK_EX | LOCK_NB);
    }
    if ($gotLock) {
        if (!cb_is_up($port)) {
            @file_put_contents($dir . '/spawn.log', date('c') . " spawning\n", FILE_APPEND);
            $cmd = 'cd ' . escapeshellarg($dir) . ' && setsid '
                 . escapeshellarg($node) . ' backend.js >> server.log 2>&1 &';
            $descriptors = [
                0 => ['file', '/dev/null', 'r'],
                1 => ['file', $dir . '/server.log', 'a'],
                2 => ['file', $dir . '/server.log', 'a'],
            ];
            $p = @proc_open($cmd, $descriptors, $pipes, $dir);
            if (is_resource($p)) {
                @proc_close($p);
            }
        }
        @flock($lock, LOCK_UN);
        @fclose($lock);
    }
    for ($i = 0; $i < 80; $i++) {
        if (cb_is_up($port)) return true;
        usleep(250000);
    }
    return false;
}

@set_time_limit(0);
ignore_user_abort(true);

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';

// Fast CORS preflight response
if ($method === 'OPTIONS') {
    if ($origin !== '') {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
    } else {
        header('Access-Control-Allow-Origin: *');
    }
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, X-ChatBoat-Bot-Api-Secret-Token');
    header('Access-Control-Allow-Methods: GET, POST, PATCH, PUT, DELETE, OPTIONS');
    header('Access-Control-Max-Age: 86400');
    http_response_code(204);
    exit;
}

if (!cb_ensure_running($BACKEND_DIR, $NODE_BIN, $PORT)) {
    if ($origin !== '') {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
    }
    http_response_code(503);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Backend is starting up, please retry in a moment.']);
    exit;
}

$uri = $_SERVER['REQUEST_URI'] ?? '/';
$url = 'http://127.0.0.1:' . $PORT . $uri;

$headers = [];
$fwd = [
    'accept',
    'accept-language',
    'authorization',
    'cookie',
    'user-agent',
    'origin',
    'referer',
    'if-none-match',
    'access-control-request-method',
    'access-control-request-headers',
    'x-requested-with',
    'x-chatboat-bot-api-secret-token',
];
foreach ($fwd as $h) {
    $k = 'HTTP_' . strtoupper(str_replace('-', '_', $h));
    if (!empty($_SERVER[$k])) {
        $headers[] = ucwords($h, '-') . ': ' . $_SERVER[$k];
    }
}
// Apache/LiteSpeed fallback for Authorization header
if (empty($_SERVER['HTTP_AUTHORIZATION']) && !empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
    $headers[] = 'Authorization: ' . $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
}
$ct = $_SERVER['CONTENT_TYPE'] ?? ($_SERVER['HTTP_CONTENT_TYPE'] ?? '');
$isMultipart = stripos($ct, 'multipart/form-data') !== false;
$body = '';
$postFields = null;

if (!in_array($method, ['GET', 'HEAD'], true)) {
    $body = file_get_contents('php://input');
    // PHP empties php://input for multipart/form-data when enable_post_data_reading is On (cPanel default)
    if ($isMultipart && ($body === '' || $body === false) && (!empty($_POST) || !empty($_FILES))) {
        $postFields = [];
        $flattenPost = static function ($data, string $prefix = '') use (&$flattenPost, &$postFields): void {
            foreach ($data as $k => $v) {
                $key = $prefix === '' ? (string)$k : $prefix . '[' . $k . ']';
                if (is_array($v)) {
                    $flattenPost($v, $key);
                } else {
                    $postFields[$key] = (string)$v;
                }
            }
        };
        $flattenPost($_POST);
        foreach ($_FILES as $field => $info) {
            if (!isset($info['tmp_name'])) continue;
            if (is_array($info['tmp_name'])) {
                foreach ($info['tmp_name'] as $idx => $tmp) {
                    if ($tmp !== '' && is_uploaded_file($tmp)) {
                        $mime = !empty($info['type'][$idx]) ? $info['type'][$idx] : 'application/octet-stream';
                        $name = !empty($info['name'][$idx]) ? $info['name'][$idx] : 'upload';
                        $postFields[$field . '[' . $idx . ']'] = new CURLFile($tmp, $mime, $name);
                    }
                }
            } elseif (($info['error'] ?? UPLOAD_ERR_OK) === UPLOAD_ERR_INI_SIZE || ($info['error'] ?? UPLOAD_ERR_OK) === UPLOAD_ERR_FORM_SIZE) {
                if ($origin !== '') {
                    header('Access-Control-Allow-Origin: ' . $origin);
                    header('Vary: Origin');
                    header('Access-Control-Allow-Credentials: true');
                }
                http_response_code(413);
                header('Content-Type: application/json');
                echo json_encode(['error' => 'Image is larger than the server PHP upload_max_filesize limit.']);
                exit;
            } elseif ($info['tmp_name'] !== '' && is_uploaded_file($info['tmp_name'])) {
                $mime = !empty($info['type']) ? $info['type'] : 'application/octet-stream';
                $name = !empty($info['name']) ? $info['name'] : 'upload';
                $postFields[$field] = new CURLFile($info['tmp_name'], $mime, $name);
            }
        }
    }
}

if ($ct !== '' && $postFields === null) {
    $headers[] = 'Content-Type: ' . $ct;
}
$headers[] = 'Expect:';
$headers[] = 'Host: chatboat.orgs.bd';
$headers[] = 'X-Forwarded-Proto: https';
$headers[] = 'X-Forwarded-For: ' . ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');

$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST  => $method,
    CURLOPT_HTTPHEADER     => $headers,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HEADER         => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 30,
    CURLOPT_TIMEOUT        => 180,
    CURLOPT_ENCODING       => '',
]);
if (!in_array($method, ['GET', 'HEAD'], true)) {
    curl_setopt($ch, CURLOPT_POSTFIELDS, $postFields !== null ? $postFields : $body);
}

$resp = curl_exec($ch);
if ($resp === false) {
    $err = curl_error($ch);
    @file_put_contents($BACKEND_DIR . '/proxy-error.log', date('c') . ' ' . $err . "\n", FILE_APPEND);
    if ($origin !== '') {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
    }
    http_response_code(502);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Backend temporarily unavailable.']);
    exit;
}
$hsize   = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
$status  = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
$rawHead = substr($resp, 0, $hsize);
$outBody = substr($resp, $hsize);
curl_close($ch);

$pass = [
    'content-type',
    'cache-control',
    'set-cookie',
    'content-disposition',
    'location',
    'etag',
    'last-modified',
    'vary',
    'access-control-allow-origin',
    'access-control-allow-credentials',
    'access-control-allow-headers',
    'access-control-allow-methods',
    'access-control-expose-headers',
];
$sawAcao = false;
foreach (preg_split("/\r?\n/", $rawHead) as $line) {
    if (stripos($line, 'HTTP/') === 0) continue;
    $pos = strpos($line, ':');
    if ($pos === false) continue;
    $name = strtolower(trim(substr($line, 0, $pos)));
    if (in_array($name, $pass, true)) {
        if ($name === 'access-control-allow-origin') {
            $sawAcao = true;
        }
        header(trim($line), false);
    }
}
if (!$sawAcao && $origin !== '') {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin', false);
    header('Access-Control-Allow-Credentials: true');
}
http_response_code($status);
echo $outBody;
