"""Local output tap for HomeArk071. Preserve the worker's playback and cancellation."""
import json, math, queue, runpy, sys, threading, time

def level(samples):
    import numpy as np
    if not samples.size:
        return 0.0
    rms = float(np.sqrt(np.mean(np.square(samples, dtype=np.float32))))
    if not math.isfinite(rms) or rms < 0.0032:
        return 0.0
    return round(min(1.0, max(0.0, (20*math.log10(rms)+50)/36)), 3)

def tap(callback, pending):
    def output(data, frames, timing, status):
        try:
            return callback(data, frames, timing, status)
        finally:
            # Never block the audio callback on IPC. Only scalar levels enter the queue.
            try:
                start=time.monotonic()+max(0, timing.outputBufferDacTime-timing.currentTime)
                if pending.qsize()<64:
                    pending.put((start, level(data)))
            except Exception:
                pass
    return output

def install(sd):
    pending=queue.SimpleQueue()
    original=sd.OutputStream
    class MeteredStream(original):
        def __init__(self,*args,**kw):
            if kw.get('callback') is not None:
                kw['callback']=tap(kw['callback'],pending)
            super().__init__(*args,**kw)
    def emit():
        last=0
        while True:
            at,value=pending.get()
            if value and at-last<.016:
                continue
            time.sleep(max(0,at-time.monotonic()))
            if time.monotonic()-at<.1:
                print(json.dumps({'level':value}),flush=True)
                last=at
    threading.Thread(target=emit,daemon=True).start()
    sd.OutputStream=MeteredStream

if __name__=='__main__':
    # The installed speech engine owns synthesis, voice choice and audio device.
    sys.argv.pop(0)
    try:
        import numpy, sounddevice
        install(sounddevice)
    except Exception:
        pass
    runpy.run_path(sys.argv[0],run_name='__main__')
