import React, { useState } from 'react'
import { useBoothStore } from '../../store/useBoothStore'
import { FilterPicker } from './FilterPicker'
import { getCssFilter } from '../../core/filters'
import { StampPicker } from './StampPicker'
import { renderStrip } from '../../services/compositorService'
import { SyncService } from '../../services/syncService'
import { PrintFormat } from '../../core/types'
import { Printer, Lock, CheckCircle2, ArrowLeftRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { sound } from '../../services/soundService'

export const ContactSheet: React.FC = () => {
  const {
    capturedPhotos,
    selectedPhotoIds,
    togglePhotoSelection,
    reorderSelectedPhotos,
    selectedFrame,
    selectedLayout,
    selectedPrintFormat,
    setPrintFormat,
    selectedFilter,
    filterIntensity,
    setFilter,
    selectedStamp,
    setStamp,
    setCompositeDataUrl,
    sessionId,
    passcode,
    videoBlob,
  } = useBoothStore()

  const [isCompositing, setIsCompositing] = useState(false)

  const targetCount = selectedLayout.slotCount
  const isReadyToPrint = selectedPhotoIds.length === targetCount

  const activeCssFilter = getCssFilter(selectedFilter, filterIntensity)

  const handlePrint = async () => {
    if (!isReadyToPrint || isCompositing) return
    sound.playClick()
    setIsCompositing(true)

    try {
      const orderedPhotos = selectedPhotoIds
        .map(id => capturedPhotos.find(p => p.id === id)?.dataUrl)
        .filter((url): url is string => !!url)

      const today = new Date()
      const dateString = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`

      const videoQrUrl = SyncService.getVideoPageUrl(sessionId)

      const compositeUrl = await renderStrip({
        photoDataUrls: orderedPhotos,
        frame: selectedFrame,
        layout: selectedLayout,
        printFormat: selectedPrintFormat,
        filter: selectedFilter,
        filterIntensity: filterIntensity,
        stampText: selectedStamp,
        dateString,
        studioWatermark: 'KOREAN 4-CUT STUDIO',
        qrData: videoQrUrl,
        passcode,
      })

      // Upload to cloud before showing ExportView so QR code & 4-digit code work immediately
      await SyncService.uploadSession(
        sessionId,
        compositeUrl,
        selectedFrame.name,
        selectedFrame.englishTitle || selectedFrame.name,
        selectedLayout.id,
        selectedFilter,
        selectedStamp,
        videoBlob,
        passcode
      ).catch(() => {})

      setCompositeDataUrl(compositeUrl)
    } catch (err) {
      console.error('Failed to render strip:', err)
    } finally {
      setIsCompositing(false)
    }
  }

  const handleMoveLeft = (index: number) => {
    sound.playClick()
    if (index > 0) reorderSelectedPhotos(index, index - 1)
  }

  const handleMoveRight = (index: number) => {
    sound.playClick()
    if (index < selectedPhotoIds.length - 1) reorderSelectedPhotos(index, index + 1)
  }

  const handlePhotoClick = (id: string) => {
    sound.playClick()
    togglePhotoSelection(id)
  }

  return (
    <div className="w-full min-h-screen bg-[#FAF8F5] text-[#1C1917] p-4 sm:p-6 flex flex-col justify-between max-w-4xl mx-auto select-none">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-black/[0.06]">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#1C1917] flex items-center gap-2.5">
            Customize Strip
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-black/[0.04] text-[#78716C] font-normal">
              {selectedPhotoIds.length}/{targetCount} Selected
            </span>
          </h2>
          <p className="text-xs text-[#78716C] mt-0.5">
            Select {targetCount} photos and arrange them in your preferred order.
          </p>
        </div>

        {/* Frame Indicator */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-black/[0.06] text-xs shadow-xs self-start sm:self-auto">
          <Lock size={13} className="text-[#FF4D6D]" />
          <span className="text-[#78716C]">Frame:</span>
          <span className="font-semibold text-[#1C1917]">{selectedFrame.name}</span>
          <span className="text-[#A8A29E]">· {selectedLayout.displayName}</span>
        </div>
      </div>

      {/* Main Selection Area */}
      <div className="my-5 space-y-5">
        {/* Reorderable Strip Tray */}
        <div className="p-4 rounded-2xl bg-white border border-black/[0.06] shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-[#1C1917] flex items-center gap-2">
              <ArrowLeftRight size={14} className="text-[#FF4D6D]" />
              <span>Print Order</span>
            </span>
            <span className="text-[11px] text-[#A8A29E]">Use arrows to reorder</span>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-6 gap-3">
            {selectedPhotoIds.map((photoId, idx) => {
              const photo = capturedPhotos.find(p => p.id === photoId)
              if (!photo) return null

              return (
                <div
                  key={photoId}
                  className="relative aspect-[3/4] rounded-xl overflow-hidden border-2 border-[#FF4D6D] bg-[#1C1917] shadow-xs flex flex-col justify-between group transition-[transform,opacity] duration-150"
                >
                  <img
                    src={photo.dataUrl}
                    alt={`Selection ${idx + 1}`}
                    style={{ filter: activeCssFilter }}
                    className="w-full h-full object-cover"
                  />
                  {/* Order badge */}
                  <div className="absolute top-1.5 left-1.5 bg-[#FF4D6D] text-white text-[10px] font-bold w-5 h-5 rounded-md flex items-center justify-center shadow-xs">
                    {idx + 1}
                  </div>
                  {/* Reorder Buttons */}
                  <div className="absolute bottom-1.5 inset-x-1.5 flex justify-between opacity-85 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => handleMoveLeft(idx)}
                      disabled={idx === 0}
                      className="p-1 rounded-md bg-white/90 hover:bg-white text-[#1C1917] border border-black/[0.06] disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D]"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveRight(idx)}
                      disabled={idx === selectedPhotoIds.length - 1}
                      className="p-1 rounded-md bg-white/90 hover:bg-white text-[#1C1917] border border-black/[0.06] disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D]"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* All Captured Photos Selector Grid */}
        <div className="p-4 rounded-2xl bg-white border border-black/[0.06] shadow-xs">
          <h3 className="text-xs font-semibold text-[#1C1917] mb-2.5">
            All Photos (tap to select or unselect)
          </h3>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            {capturedPhotos.map((photo, i) => {
              const isSelected = selectedPhotoIds.includes(photo.id)
              const selectedIdx = selectedPhotoIds.indexOf(photo.id)

              return (
                <div
                  key={photo.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handlePhotoClick(photo.id)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      handlePhotoClick(photo.id)
                    }
                  }}
                  className={`relative aspect-[3/4] rounded-xl overflow-hidden cursor-pointer border transition-[transform,opacity,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D] ${
                    isSelected
                      ? 'border-[#FF4D6D] ring-2 ring-[#FF4D6D]/20 shadow-xs'
                      : 'border-black/[0.06] opacity-80 hover:opacity-100 bg-[#F4F1EC]'
                  }`}
                >
                  <img
                    src={photo.dataUrl}
                    alt={`Shot ${i + 1}`}
                    style={{ filter: activeCssFilter }}
                    className="w-full h-full object-cover"
                  />
                  {isSelected && (
                    <div className="absolute top-1.5 right-1.5 bg-[#FF4D6D] text-white p-0.5 rounded-full shadow-xs">
                      <CheckCircle2 size={13} />
                    </div>
                  )}
                  {isSelected && (
                    <div className="absolute bottom-1.5 left-1.5 bg-black/80 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md">
                      #{selectedIdx + 1}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Filter Picker */}
        <FilterPicker selectedFilter={selectedFilter} onSelectFilter={setFilter} />

        {/* Stamp Picker */}
        <div className="p-4 rounded-2xl bg-white border border-black/[0.06] shadow-xs">
          <StampPicker selectedStamp={selectedStamp} onSelectStamp={setStamp} />
        </div>

        {/* Print Format Switcher */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-white border border-black/[0.06] shadow-xs">
          <div>
            <span className="text-xs font-semibold text-[#1C1917]">Print Format:</span>
            <p className="text-[11px] text-[#78716C] mt-0.5">
              Twin Strip (1+1) prints two duplicate strips side by side to share with friends.
            </p>
          </div>
          <div className="flex items-center gap-1.5 p-1 bg-[#FAF8F5] rounded-xl border border-black/[0.05]">
            <button
              type="button"
              onClick={() => {
                sound.playClick()
                setPrintFormat(PrintFormat.singleStrip)
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-[background-color,color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D] ${
                selectedPrintFormat.id === 'singleStrip'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              Single Strip
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick()
                setPrintFormat(PrintFormat.twinStrip)
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-[background-color,color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D] ${
                selectedPrintFormat.id === 'twinStrip'
                  ? 'bg-[#FF4D6D] text-white shadow-xs'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              Twin Strip (1+1)
            </button>
          </div>
        </div>
      </div>

      {/* Footer CTA Bar */}
      <div className="pt-4 border-t border-black/[0.06] flex flex-col sm:flex-row items-center justify-between gap-4">
        <span className="text-xs text-[#78716C]">
          {isReadyToPrint
            ? 'Ready to print!'
            : `Select ${targetCount - selectedPhotoIds.length} more photos.`}
        </span>

        <button
          type="button"
          onClick={handlePrint}
          disabled={!isReadyToPrint || isCompositing}
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-8 py-3 rounded-xl bg-[#FF4D6D] hover:bg-[#E11D48] disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-xs shadow-xs transition-transform duration-150 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D]"
        >
          <Printer size={16} />
          <span>{isCompositing ? 'Rendering...' : 'Print Strip'}</span>
        </button>
      </div>
    </div>
  )
}
