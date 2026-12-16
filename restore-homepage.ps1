
$ErrorActionPreference = "Stop"

try {
    $target = ".\src\app\HomePageClient.tsx"
    $original = "C:\Users\Varis\Desktop\SELBU-HOMEPAGE-RESTORE-BACKUP-20261215\HomePageClient-ORIGINAL-BACKUP.tsx"

    if (!(Test-Path $target)) { throw "Target file haipo." }
    if (!(Test-Path $original)) { throw "Original backup haipo." }

    $current = [IO.File]::ReadAllText((Resolve-Path $target))
    $old = [IO.File]::ReadAllText($original)
    $updated = $current

    # Restore original category map.
    $mapPattern = 'const categoryImages: Record<string, string> = \{.*?\};'
    $oldMap = [regex]::Match($old, $mapPattern, 'Singleline')

    if (!$oldMap.Success) { throw "Original category map haipo." }
    if ([regex]::Matches($updated, $mapPattern, 'Singleline').Count -ne 1) {
        throw "Current category map haijapatikana mara moja tu."
    }

    $updated = [regex]::Replace(
        $updated,
        $mapPattern,
        [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $oldMap.Value },
        1
    )

    # Restore original 14-slide array.
    $slidesPattern = 'const heroSlides = \[.*?\];'
    $oldSlides = [regex]::Match($old, $slidesPattern, 'Singleline')

    if (!$oldSlides.Success) { throw "Original slides hazijapatikana." }

    $slideCount = ([regex]::Matches($oldSlides.Value, 'https://images\.unsplash\.com/')).Count
    if ($slideCount -ne 14) { throw "Original slideshow si picha 14." }

    if ($updated -match 'const heroSlides\s*=') {
        throw "heroSlides tayari ipo kwenye current file."
    }

    $updated = [regex]::Replace(
        $updated,
        $mapPattern,
        [System.Text.RegularExpressions.MatchEvaluator]{
            param($m) $m.Value + "`r`n`r`n" + $oldSlides.Value
        },
        1
    )

    # Replace only the homepage slideshow state/effect.
    $statePattern = '(?s)  const \[heroSlideIndex, setHeroSlideIndex\] = useState\(0\);.*?  \}, \[\]\);'

    if ([regex]::Matches($updated, $statePattern).Count -ne 1) {
        throw "Homepage slideshow state haijapatikana mara moja tu."
    }

    $newState = @'
  const [activeHeroSlide, setActiveHeroSlide] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveHeroSlide((current) => (current + 1) % heroSlides.length);
    }, 5000);

    return () => window.clearInterval(timer);
  }, []);
'@

    $updated = [regex]::Replace(
        $updated,
        $statePattern,
        [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $newState },
        1
    )

    # Replace only the background slideshow JSX.
    $heroStart = $updated.IndexOf('id="home"')
    if ($heroStart -lt 0) { throw "Homepage hero haipo." }

    $layerStart = $updated.IndexOf(
        "{/* Background slides. The left-side cream fade keeps the message readable. */}",
        $heroStart
    )
    $fadeStart = $updated.IndexOf(
        "{/* Fade the photo from left to right",
        $heroStart
    )

    if ($layerStart -lt 0 -or $fadeStart -lt 0 -or $fadeStart -le $layerStart) {
        throw "Hero slideshow boundaries hazijapatikana."
    }

    $newLayer = @'
        {/* BACKGROUND SLIDESHOW */}
        <div className="absolute inset-0 -z-20 overflow-hidden">
          {heroSlides.map((image, index) => (
            <div
              key={image}
              aria-hidden={activeHeroSlide !== index}
              className="absolute inset-0 bg-cover bg-center transition-opacity duration-1000 ease-in-out"
              style={{
                backgroundImage: `url('${image}')`,
                backgroundPosition: [
                  "72% 46%",
                  "70% 44%",
                  "76% 48%",
                  "72% 50%",
                  "78% 46%",
                  "76% 48%",
                  "72% 45%",
                  "74% 48%",
                  "72% 46%",
                  "76% 48%",
                  "72% 46%",
                  "76% 48%",
                  "76% 46%",
                ][index] ?? "72% 46%",
                opacity: activeHeroSlide === index ? 1 : 0,
              }}
            />
          ))}
        </div>

'@

    $updated = $updated.Substring(0, $layerStart) + $newLayer + $updated.Substring($fadeStart)

    # Restore original warm overlay.
    $overlayPattern = '(?s)<div\s+aria-hidden="true"\s+className="absolute inset-0 -z-10"\s+style=\{\{.*?\}\}\s*/>'

    $newOverlay = @'
        {/* ORIGINAL WARM BACKGROUND OVERLAY */}
        <div className="absolute inset-0 -z-10" style={{ background: "linear-gradient(90deg, rgba(248,232,216,1) 0%, rgba(248,232,216,0.98) 24%, rgba(248,232,216,0.90) 40%, rgba(248,232,216,0.58) 56%, rgba(248,232,216,0.16) 74%, rgba(248,232,216,0.02) 100%)" }} />
'@

    if ([regex]::Matches($updated, $overlayPattern).Count -ne 1) {
        throw "Hero overlay haijapatikana mara moja tu."
    }

    $updated = [regex]::Replace(
        $updated,
        $overlayPattern,
        [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $newOverlay },
        1
    )

    # Restore manual slideshow controls.
    $controls = @'

        {/* SUBTLE SLIDESHOW CONTROLS */}
        <div className="absolute bottom-4 right-5 flex items-center gap-2 sm:bottom-6 sm:right-10 lg:right-14">
          <button
            type="button"
            aria-label={sw ? "Picha iliyopita" : "Previous slide"}
            onClick={() =>
              setActiveHeroSlide((current) =>
                (current - 1 + heroSlides.length) % heroSlides.length
              )
            }
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#a66b0a]/40 bg-white/50 text-lg text-[#292622] backdrop-blur-sm transition hover:bg-white"
          >
            ‹
          </button>

          {heroSlides.map((image, index) => (
            <button
              key={image}
              type="button"
              aria-label={`${sw ? "Picha" : "Slide"} ${index + 1}`}
              aria-current={activeHeroSlide === index ? "true" : undefined}
              onClick={() => setActiveHeroSlide(index)}
              className={`h-2 rounded-full transition-all ${
                activeHeroSlide === index
                  ? "w-6 bg-[#c17b00]"
                  : "w-2 bg-[#a66b0a]/40 hover:bg-[#a66b0a]"
              }`}
            />
          ))}

          <button
            type="button"
            aria-label={sw ? "Picha inayofuata" : "Next slide"}
            onClick={() =>
              setActiveHeroSlide((current) => (current + 1) % heroSlides.length)
            }
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#a66b0a]/40 bg-white/50 text-lg text-[#292622] backdrop-blur-sm transition hover:bg-white"
          >
            ›
          </button>
        </div>
'@

    if ($updated.Contains("SUBTLE SLIDESHOW CONTROLS")) {
        throw "Slideshow controls tayari zipo."
    }

    $heroEnd = $updated.IndexOf("</section>", $heroStart)
    if ($heroEnd -lt 0) { throw "Mwisho wa hero section haujapatikana." }

    $updated = $updated.Insert($heroEnd, $controls + "`r`n")

    # Validate before writing.
    if ($updated -match 'heroSlideIndex|setHeroSlideIndex') {
        throw "Old slideshow references bado zipo."
    }

    if ($updated -notmatch 'activeHeroSlide') { throw "New slideshow state haipo." }
    if ($updated -notmatch 'duration-1000') { throw "Transition haipo." }
    if ($updated -notmatch '5000\)') { throw "Five-second timer haipo." }
    if ($updated -notmatch 'Previous slide') { throw "Previous control haipo." }
    if ($updated -notmatch 'Next slide') { throw "Next control haipo." }

    $categoryIds = @(
        'photo-1498049794561-7780e7231661',
        'photo-1511707171634-5f897ff02aa9',
        'photo-1483985988355-763728e1935b',
        'photo-1542291026-7eec264c27ff',
        'photo-1584917865442-de89df76afd3',
        'photo-1600210492486-724fe5c67fb0',
        'photo-1596462502278-27bfdc403348',
        'photo-1517836357463-d25dfeac3438',
        'photo-1500382017468-9049fed747ef',
        'photo-1504674900247-0877df9cc836',
        'photo-1490312278390-ab64016e0aa9'
    )

    foreach ($id in $categoryIds) {
        if (!$updated.Contains($id)) { throw "Category image haipo: $id" }
    }

    # Write candidate and verify before replacing the real file.
    $candidate = "$target.RESTORE-CANDIDATE"
    $safeBackup = "$target.BEFORE-VERIFIED-RESTORE"

    [IO.File]::WriteAllText($candidate, $updated, [Text.UTF8Encoding]::new($false))

    if ([IO.File]::ReadAllText($candidate) -ne $updated) {
        throw "Candidate verification imeshindwa."
    }

    Copy-Item $target $safeBackup -Force
    Copy-Item $candidate $target -Force

    $targetHash = (Get-FileHash $target -Algorithm SHA256).Hash
    $candidateHash = (Get-FileHash $candidate -Algorithm SHA256).Hash

    if ($targetHash -ne $candidateHash) {
        Copy-Item $safeBackup $target -Force
        throw "Hash hazilingani. Original file imerejeshwa."
    }

    Write-Host "`nRESTORE SUCCESSFUL" -ForegroundColor Green
    Write-Host "Original slideshow: 14 images"
    Write-Host "Original category images: 11"
    Write-Host "Transition: 1000ms"
    Write-Host "Interval: 5000ms"
    Write-Host "Safety backup: $safeBackup"
}
catch {
    Write-Host "`nRESTORE STOPPED: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Hakuna mabadiliko ya target yaliyofanywa na script hii kabla ya hatua ya mwisho."
}
