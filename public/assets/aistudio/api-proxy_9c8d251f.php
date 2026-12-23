<?php
// Reverse proxy: forwards /api/* and /bot<token>/* to the local Node.js backend,
// starting the backend automatically if it is not running.
$BACKEND_DIR = '/home2/kelvin/chatboat-backend';
$NODE_BIN    = '/home2/kelvin/nodeapp/node-v22.14.0-linux-x64/bin/node';
$PORT        = 39281;

function cb_is_up(int $port): bool {
    $f = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.25);
    if ($f) { fclose($f); return true; }
    return false;
}

function cb_ensure_running(string $dir, string $node, int $port): bool {
    if (cb_is_up($port)) return true;
    $lockPath = $dir . '/start.lock';
    $lock = @fopen($lockPath, 'c');
    $gotLock = false;
    if ($lock) { $gotLock = @flock($lock, LOCK_EX | LOCK_NB); }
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
            if (is_resource($p)) { @proc_close($p); }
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

if (!cb_ensure_running($BACKEND_DIR, $NODE_BIN, $PORT)) {
    http_response_code(503);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Backend is starting up, please retry in a moment.']);
    exit;
}

$uri    = $_SERVER['REQUEST_URI'] ?? '/';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$url    = 'http://127.0.0.1:' . $PORT . $uri;

$headers = [];
$fwd = ['accept', 'accept-language', 'authorization', 'cookie', 'user-agent', 'origin', 'referer', 'if-none-match'];
foreach ($fwd as $h) {
    $k = 'HTTP_' . strtoupper(str_replace('-', '_', $h));
    if (!empty($_SERVER[$k])) {
        $headers[] = ucwords($h, '-') . ': ' . $_SERVER[$k];
    }
}
$ct = $_SERVER['CONTENT_TYPE'] ?? ($_SERVER['HTTP_CONTENT_TYPE'] ?? '');
if ($ct !== '') {
    $headers[] = 'Content-Type: ' . $ct;
}
$headers[] = 'Host: chatboat.orgs.bd';
$headers[] = 'X-Forwarded-Proto: https';
$headers[] = 'X-Forwarded-For: ' . ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');

$body = '';
if (!in_array($method, ['GET', 'HEAD'], true)) {
    $body = file_get_contents('php://input');
}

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
    curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
}

$resp = curl_exec($ch);
if ($resp === false) {
    $err = curl_error($ch);
    @file_put_contents($BACKEND_DIR . '/proxy-error.log', date('c') . ' ' . $err . "\n", FILE_APPEND);
    http_response_code(502);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Backend temporarily unavailable.']);
    exit;
}
$hsize  = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
$status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
$rawHead = substr($resp, 0, $hsize);
$outBody = substr($resp, $hsize);
curl_close($ch);

$pass = ['content-type', 'cache-control', 'set-cookie', 'content-disposition', 'location', 'etag', 'last-modified', 'vary'];
foreach (preg_split("/\r?\n/", $rawHead) as $line) {
    if (stripos($line, 'HTTP/') === 0) continue;
    $pos = strpos($line, ':');
    if ($pos === false) continue;
    $name = strtolower(trim(substr($line, 0, $pos)));
    if (in_array($name, $pass, true)) {
        header(trim($line), false);
    }
}
http_response_code($status);
echo $outBody;
