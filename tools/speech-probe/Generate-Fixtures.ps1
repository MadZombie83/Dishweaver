param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$speechPath = Join-Path $OutputDirectory 'speech.wav'
$voice = New-Object -ComObject SAPI.SpVoice
$stream = New-Object -ComObject SAPI.SpFileStream
try {
    $stream.Format.Type = 22 # SAFT22kHz16BitMono, standard WAV, local Windows TTS.
    $stream.Open($speechPath, 3, $false)
    $voice.AudioOutputStream = $stream
    $voice.Speak('Use one and a half cups of milk, two tablespoons of sugar, and one quarter teaspoon of salt. Stir, then cook for twenty minutes.') | Out-Null
} finally {
    $stream.Close()
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($voice)
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($stream)
}
$silencePath = Join-Path $OutputDirectory 'silence.wav'
$writer = [IO.BinaryWriter]::new([IO.File]::Create($silencePath))
try {
    $writer.Write([Text.Encoding]::ASCII.GetBytes('RIFF'))
    $writer.Write([int]64036)
    $writer.Write([Text.Encoding]::ASCII.GetBytes('WAVEfmt '))
    $writer.Write([int]16)
    $writer.Write([int16]1)
    $writer.Write([int16]1)
    $writer.Write([int]16000)
    $writer.Write([int]32000)
    $writer.Write([int16]2)
    $writer.Write([int16]16)
    $writer.Write([Text.Encoding]::ASCII.GetBytes('data'))
    $writer.Write([int]64000)
    $writer.Write([byte[]]::new(64000))
} finally { $writer.Dispose() }
Get-Item -LiteralPath $speechPath, $silencePath | Select-Object Name, Length
