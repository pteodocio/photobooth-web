import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { CameraService } from '../src/services/cameraService'
import { useBoothStore } from '../src/store/useBoothStore'
import { CameraPrepStep } from '../src/components/booth/CameraPrepStep'
import { WebcamViewfinder } from '../src/components/booth/WebcamViewfinder'
import { AnimatedBtsStrip } from '../src/components/booth/AnimatedBtsStrip'
import { VideoRecorderService } from '../src/services/videoRecorderService'
import { BUNDLED_FRAMES } from '../src/core/frames'
import { LayoutType } from '../src/core/types'

function createMockStream(facingMode?: 'user' | 'environment', label = '') {
  const stop = vi.fn()
  const track = {
    stop,
    label,
    getSettings: () => (facingMode ? { facingMode, deviceId: `dev_${facingMode}` } : {}),
  } as unknown as MediaStreamTrack

  return {
    stream: {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream,
    stop,
  }
}

describe('Front & Back Camera Orientation, Switching, Capture, and BTS Tests', () => {
  beforeEach(() => {
    CameraService.stopCamera()
    useBoothStore.getState().resetSession()
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
    HTMLMediaElement.prototype.pause = vi.fn()
  })

  afterEach(() => {
    CameraService.stopCamera()
    vi.restoreAllMocks()
  })

  it('keeps back camera un-mirrored and front camera mirrored based on hardware track settings and labels', () => {
    const front = createMockStream('user', 'Front Camera')
    const back = createMockStream('environment', 'Back Triple Camera')
    const labelOnlyBack = createMockStream(undefined, 'Rear Camera 0')
    const desktopUsb = createMockStream(undefined, 'USB Video Device')

    expect(CameraService.detectShouldMirror(front.stream, 'user')).toBe(true)
    expect(CameraService.detectShouldMirror(back.stream, 'environment')).toBe(false)
    // Even if user requested 'user', an environment hardware track must never mirror
    expect(CameraService.detectShouldMirror(back.stream, 'user')).toBe(false)
    expect(CameraService.detectShouldMirror(labelOnlyBack.stream, 'user')).toBe(false)
    expect(CameraService.detectShouldMirror(desktopUsb.stream, 'user')).toBe(true)
    expect(CameraService.detectShouldMirror(desktopUsb.stream, 'environment')).toBe(false)
  })

  it('captures back-camera frames upright with 5-arg drawImage and zero horizontal or vertical flips (portrait & landscape)', () => {
    const drawImageCalls: unknown[][] = []
    const scaleCalls: number[][] = []

    const origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName === 'canvas') {
        const fakeCanvas = {
          width: 0,
          height: 0,
          getContext: () => ({
            drawImage: (...args: unknown[]) => drawImageCalls.push(args),
            translate: vi.fn(),
            scale: (sx: number, sy: number) => scaleCalls.push([sx, sy]),
          }),
          toDataURL: () => 'data:image/jpeg;base64,backShot',
        }
        return fakeCanvas as unknown as HTMLCanvasElement
      }
      return origCreateElement(tagName)
    }) as typeof document.createElement)

    // 1. Mobile portrait rear camera stream (960x1280)
    const portraitVideo = { videoWidth: 960, videoHeight: 1280 } as HTMLVideoElement
    const portraitOut = CameraService.captureFrame(portraitVideo, false)

    expect(portraitOut).toBe('data:image/jpeg;base64,backShot')
    expect(scaleCalls).toHaveLength(0) // Neither scale(-1, 1) nor scale(1, -1)
    expect(drawImageCalls).toHaveLength(1)
    // 5-arg drawImage: (video, -cropX, -cropY, videoW, videoH) where cropH = 720, cropY = (1280 - 720) / 2 = 280
    expect(drawImageCalls[0]).toEqual([portraitVideo, -0, -280, 960, 1280])

    // 2. Landscape rear camera stream (1920x1080)
    drawImageCalls.length = 0
    const landscapeVideo = { videoWidth: 1920, videoHeight: 1080 } as HTMLVideoElement
    CameraService.captureFrame(landscapeVideo, false)

    expect(scaleCalls).toHaveLength(0)
    expect(drawImageCalls).toHaveLength(1)
    // cropW = 1440, cropX = (1920 - 1440) / 2 = 240
    expect(drawImageCalls[0]).toEqual([landscapeVideo, -240, -0, 1920, 1080])
  })

  it('captures front-camera frames by blitting video with identity CTM first, then mirroring horizontally without vertical flip', () => {
    const drawImageCalls: unknown[][] = []
    const scaleCalls: number[][] = []

    const origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName === 'canvas') {
        const fakeCanvas = {
          width: 0,
          height: 0,
          getContext: () => ({
            drawImage: (...args: unknown[]) => drawImageCalls.push(args),
            translate: vi.fn(),
            scale: (sx: number, sy: number) => scaleCalls.push([sx, sy]),
          }),
          toDataURL: () => 'data:image/jpeg;base64,frontShot',
        }
        return fakeCanvas as unknown as HTMLCanvasElement
      }
      return origCreateElement(tagName)
    }) as typeof document.createElement)

    const frontVideo = { videoWidth: 1280, videoHeight: 960 } as HTMLVideoElement
    const out = CameraService.captureFrame(frontVideo, true)

    expect(out).toBe('data:image/jpeg;base64,frontShot')
    // Pass 1: 5-arg identity blit from video; Pass 2: horizontal mirror on 2D canvas
    expect(drawImageCalls).toHaveLength(2)
    expect(drawImageCalls[0]).toEqual([frontVideo, -0, -0, 1280, 960])
    expect(scaleCalls).toEqual([[-1, 1]]) // Horizontal mirror only; sy is +1 (never vertically inverted)
  })

  it('stops previous camera stream, prevents leaked concurrent streams, and switches cleanly between front and back cameras', async () => {
    const front1 = createMockStream('user', 'Front Camera')
    const back1 = createMockStream('environment', 'Back Camera')
    const front2 = createMockStream('user', 'Front Camera')

    const getUserMediaMock = vi
      .fn()
      .mockResolvedValueOnce(front1.stream)
      .mockResolvedValueOnce(back1.stream)
      .mockResolvedValueOnce(front2.stream)

    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: getUserMediaMock },
      writable: true,
    })

    const videoEl = document.createElement('video')

    // 1. Start front camera
    await CameraService.startCamera(videoEl, 'user')
    expect(CameraService.isMirrored()).toBe(true)
    expect(CameraService.getFacingMode()).toBe('user')

    // 2. Switch to back camera -> front1 stream must be stopped
    await CameraService.startCamera(videoEl, 'environment')
    expect(front1.stop).toHaveBeenCalledTimes(1)
    expect(CameraService.isMirrored()).toBe(false)
    expect(CameraService.getFacingMode()).toBe('environment')

    // 3. Switch back to front camera -> back1 stream must be stopped
    await CameraService.startCamera(videoEl, 'user')
    expect(back1.stop).toHaveBeenCalledTimes(1)
    expect(CameraService.isMirrored()).toBe(true)
    expect(CameraService.getFacingMode()).toBe('user')
  })

  it('removes selfie mirror CSS class on live preview when switched to back camera and preserves selection into capture', async () => {
    const front = createMockStream('user', 'Front')
    const back = createMockStream('environment', 'Back')
    const backCapture = createMockStream('environment', 'Back')

    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi
          .fn()
          .mockResolvedValueOnce(front.stream)
          .mockResolvedValueOnce(back.stream)
          .mockResolvedValueOnce(backCapture.stream),
      },
      writable: true,
    })

    const { unmount } = render(<CameraPrepStep />)

    await act(async () => {
      await Promise.resolve()
    })

    let video = document.querySelector('video')!
    expect(video.className).toContain('-scale-x-100')
    expect(video.className).not.toContain('-scale-y-100')

    // Switch to back camera in CameraPrepStep
    const switchBtn = screen.getByTitle('Switch Camera')
    await act(async () => {
      fireEvent.click(switchBtn)
      await Promise.resolve()
    })

    expect(useBoothStore.getState().facingMode).toBe('environment')
    expect(useBoothStore.getState().isCameraMirrored).toBe(false)
    expect(video.className).not.toContain('-scale-x-100')
    expect(video.className).not.toContain('-scale-y-100')

    unmount()

    // Proceed to WebcamViewfinder -> retains back camera without resetting to front
    render(<WebcamViewfinder onExit={() => {}} />)
    await act(async () => {
      await Promise.resolve()
    })

    video = document.querySelector('video')!
    expect(useBoothStore.getState().facingMode).toBe('environment')
    expect(video.className).not.toContain('-scale-x-100')
  })

  it('renders BTS video slots with front-camera mirroring only on front shots and natural orientation on back shots', async () => {
    const frame = BUNDLED_FRAMES[0]
    const mixedPhotos = [
      {
        id: 'p1',
        index: 0,
        dataUrl: 'data:image/jpeg;base64,front1',
        timestamp: 1,
        btsClipUrl: 'blob:front_clip_1',
        isMirrored: true,
      },
      {
        id: 'p2',
        index: 1,
        dataUrl: 'data:image/jpeg;base64,back2',
        timestamp: 2,
        btsClipUrl: 'blob:back_clip_2',
        isMirrored: false,
      },
      {
        id: 'p3',
        index: 2,
        dataUrl: 'data:image/jpeg;base64,front3',
        timestamp: 3,
        btsClipUrl: 'blob:front_clip_3',
        isMirrored: true,
      },
      {
        id: 'p4',
        index: 3,
        dataUrl: 'data:image/jpeg;base64,back4',
        timestamp: 4,
        btsClipUrl: 'blob:back_clip_4',
        isMirrored: false,
      },
    ]

    render(
      <AnimatedBtsStrip
        photos={mixedPhotos}
        frame={frame}
        layout={LayoutType.fourCut}
      />
    )

    const videos = document.querySelectorAll('video')
    expect(videos).toHaveLength(4)
    expect(videos[0].className).toContain('-scale-x-100')
    expect(videos[1].className).not.toContain('-scale-x-100')
    expect(videos[2].className).toContain('-scale-x-100')
    expect(videos[3].className).not.toContain('-scale-x-100')

    const exportedBlob = await VideoRecorderService.createMotionStripVideo({
      photoDataUrls: mixedPhotos.map(p => p.dataUrl),
      btsClipBlobs: mixedPhotos.map(p => p.btsClipUrl),
      btsClipMirrored: mixedPhotos.map(p => p.isMirrored),
      frame,
      layout: LayoutType.fourCut,
      durationSeconds: 3,
    })
    expect(exportedBlob).toBeDefined()
  })

  it('picks the primary 1x rear camera instead of ultra-wide, telephoto, or macro lenses', () => {
    const devices = [
      { kind: 'videoinput', deviceId: 'front1', label: 'Front Camera', groupId: 'g1', toJSON: () => ({}) },
      { kind: 'videoinput', deviceId: 'uw', label: 'Back Ultra Wide Camera', groupId: 'g1', toJSON: () => ({}) },
      { kind: 'videoinput', deviceId: 'tele', label: 'Back Telephoto Camera', groupId: 'g1', toJSON: () => ({}) },
      { kind: 'videoinput', deviceId: 'main', label: 'Back Camera', groupId: 'g1', toJSON: () => ({}) },
    ] as MediaDeviceInfo[]

    const picked = CameraService.pickPreferredRearDevice(devices, 'front1')
    expect(picked?.deviceId).toBe('main')
  })

  it('requests native rear camera FOV without forcing 1280x960 and resets hardware zoom to natural 1x', async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined)
    const rearTrack = {
      stop: vi.fn(),
      label: 'Back Camera',
      getSettings: () => ({ facingMode: 'environment', deviceId: 'rear_main', zoom: 2.2 }),
      getCapabilities: () => ({ zoom: { min: 0.5, max: 5, step: 0.1 } }),
      applyConstraints,
    } as unknown as MediaStreamTrack

    const rearStream = {
      getTracks: () => [rearTrack],
      getVideoTracks: () => [rearTrack],
    } as unknown as MediaStream

    const getUserMediaMock = vi.fn().mockResolvedValue(rearStream)
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: getUserMediaMock },
      writable: true,
    })

    const videoEl = document.createElement('video')
    await CameraService.startCamera(videoEl, 'environment')

    // Rear camera constraint must not force width/height crop
    const passedConstraints = getUserMediaMock.mock.calls[0][0] as MediaStreamConstraints
    const videoConstraint = passedConstraints.video as MediaTrackConstraints
    expect(videoConstraint.facingMode).toEqual({ exact: 'environment' })
    expect(videoConstraint.width).toBeUndefined()
    expect(videoConstraint.height).toBeUndefined()

    // Hardware zoom must be reset from 2.2x back to natural 1x
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [{ zoom: 1 }],
    })

    // Zoom helper clamps strictly to real hardware capabilities
    const clamped = await CameraService.setZoom(99)
    expect(clamped).toBe(5)
    expect(applyConstraints).toHaveBeenLastCalledWith({
      advanced: [{ zoom: 5 }],
    })
  })
})
