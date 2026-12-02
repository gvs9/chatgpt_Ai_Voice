param(
  [int]$Port = 8080,
  [switch]$NoOpen
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Prefix = "http://localhost:$Port/"

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".txt"  = "text/plain; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
}

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "ChatGPT Smart Voice Notes prototype running at $Prefix"
Write-Host "Press Ctrl+C to stop."

if (-not $NoOpen) {
  Start-Process $Prefix
}

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $ReqPath = $Context.Request.Url.AbsolutePath.TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($ReqPath)) { $ReqPath = "index.html" }

    # Prevent directory traversal outside workspace root
    $Candidate = [System.IO.Path]::GetFullPath((Join-Path $Root $ReqPath))
    $RootFull = [System.IO.Path]::GetFullPath($Root)

    $Response = $Context.Response
    if (-not $Candidate.StartsWith($RootFull, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $Candidate -PathType Leaf)) {
      $Response.StatusCode = 404
      $Bytes = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
      $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
      $Response.Close()
      continue
    }

    $Ext = [System.IO.Path]::GetExtension($Candidate).ToLowerInvariant()
    $Response.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
    $Bytes = [System.IO.File]::ReadAllBytes($Candidate)
    $Response.ContentLength64 = $Bytes.Length
    $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
    $Response.Close()
  }
}
finally {
  $Listener.Stop()
  $Listener.Close()
}
