import React, { useEffect, useRef } from 'react'
import { Camera, QrCode, Smartphone } from 'lucide-react'
import { sound } from '../../services/soundService'
import { BUNDLED_FRAMES } from '../../core/frames'
import { LayoutType } from '../../core/types'
import { renderFrameToCanvas, getSamplePhotos } from '../../services/compositorService'

interface HeroSectionProps {
  onStartBooth: () => void
  onOpenRetrieve: () => void
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onStartBooth,
  onOpenRetrieve,
}) => {
  const stripOneRef = useRef<HTMLCanvasElement>(null)
  const stripTwoRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const samplePhotos = getSamplePhotos()
    const frameOne =
      BUNDLED_FRAMES.find(f => f.id === 'badoc_ward_christmas_wonderland') || BUNDLED_FRAMES[1] || BUNDLED_FRAMES[0]
    const frameTwo =
      BUNDLED_FRAMES.find(f => f.id === 'badoc_ward_christmas_party') || BUNDLED_FRAMES[0]

    if (stripOneRef.current && frameOne) {
      renderFrameToCanvas(stripOneRef.current, frameOne, LayoutType.fourCut, samplePhotos)
    }
    if (stripTwoRef.current && frameTwo) {
      renderFrameToCanvas(stripTwoRef.current, frameTwo, LayoutType.fourCut, samplePhotos)
    }
  }, [])

  return (
    <section className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-16 pb-16 flex flex-col md:flex-row items-center justify-between gap-12 select-none">
      {/* Left Column: Clean Brand Copy */}
      <div className="flex-1 max-w-lg text-left">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF0F3] text-[#FF4D6D] text-xs font-medium mb-5 border border-[#FF4D6D]/15">
          <span className="w-1.5 h-1.5 rounded-full bg-[#FF4D6D]" />
          <span>Korean 4-Cut Self Studio</span>
        </div>

        <h1 className="text-4xl sm:text-5xl font-bold text-[#1C1917] tracking-tight leading-tight mb-4">
          Korean 4-cut photo booth in your browser.
        </h1>

        <p className="text-base text-[#78716C] mb-8 leading-relaxed max-w-md">
          Aesthetic 4-cut self-photo studio with authentic frames, filters, and behind-the-scenes video.
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              sound.playClick()
              onStartBooth()
            }}
            className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#FF4D6D] hover:bg-[#E11D48] text-white text-xs font-semibold shadow-xs transition-transform duration-150 cursor-pointer transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D]"
          >
            <Camera size={15} />
            <span>Start Booth</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick()
              onOpenRetrieve()
            }}
            className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-black/[0.03] text-[#1C1917] text-xs font-medium border border-black/[0.08] shadow-xs transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D]"
          >
            <QrCode size={15} />
            <span>Find Photos</span>
          </button>

          <a
            href="/apk/photobooth-release.apk"
            download="photobooth-release.apk"
            className="flex items-center gap-1.5 px-4 py-3 rounded-xl bg-black/[0.02] hover:bg-black/[0.05] text-[#78716C] hover:text-[#1C1917] text-xs font-medium border border-black/[0.05] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D]"
          >
            <Smartphone size={14} />
            <span>APK (54MB)</span>
          </a>
        </div>
      </div>

      {/* Right Column: Real Rendered Event Photo Strips */}
      <div className="relative flex items-center justify-center p-4">
        <div className="w-36 sm:w-40 aspect-[1/3] rounded-2xl overflow-hidden photo-card-shadow rotate-[-5deg] border border-black/[0.08] bg-[#0F382A]">
          <canvas
            ref={stripOneRef}
            width={240}
            height={720}
            aria-label="Emerald Pine Christmas strip preview"
            className="w-full h-full object-contain block"
          />
        </div>

        <div className="w-36 sm:w-40 aspect-[1/3] rounded-2xl overflow-hidden photo-card-shadow rotate-[4deg] -ml-8 border border-black/[0.08] bg-[#8B0000] z-10">
          <canvas
            ref={stripTwoRef}
            width={240}
            height={720}
            aria-label="Badoc Ward Christmas Party strip preview"
            className="w-full h-full object-contain block"
          />
        </div>
      </div>
    </section>
  )
}
