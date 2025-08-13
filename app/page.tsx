'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import JSZip from "jszip";
import { Image as ImageIcon, Trash2, Zap, Moon, Sun, Settings2, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// ---------- Helpers ----------
const prettyBytes = (bytes: number) => {
  if (bytes === 0) return "0 B";
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${sizes[i]}`;
};

const readFile = (file: File) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });

async function loadImageBitmap(arrayBuffer: ArrayBuffer): Promise<any> {
  const blob = new Blob([arrayBuffer]);
  try {
    return await createImageBitmap(blob);
  } catch {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(blob);
    });
  }
}

async function compressImage({
  image,
  maxW,
  maxH,
  quality,
  type,
}: {
  image: any;
  maxW?: number;
  maxH?: number;
  quality: number;
  type: "auto" | "jpeg" | "png" | "webp" | "avif";
}) {
  const { width, height } = image;
  const ratio = Math.min(1, maxW ? maxW / width : 1, maxH ? maxH / height : 1);
  const targetW = Math.max(1, Math.round(width * ratio));
  const targetH = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, targetW, targetH);

  const mime = type === "auto" ? "image/jpeg" : `image/${type}`;
  const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), mime, quality));
  const arrayBuffer = await blob.arrayBuffer();
  return {
    blob,
    arrayBuffer,
    width: targetW,
    height: targetH,
    size: blob.size,
    mime,
  };
}

type QueueItem = {
  id: string;
  name: string;
  file: File;
  size: number;
  previewUrl?: string;
};

export default function ImageCompressorPro() {
  const [dark, setDark] = useState(true);
  // ✅ Put/remove .dark on <html>
  useEffect(() => {
    const el = document.documentElement;
    dark ? el.classList.add("dark") : el.classList.remove("dark");
  }, [dark]);

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [quality, setQuality] = useState(0.72);
  const [format, setFormat] = useState<"auto" | "jpeg" | "png" | "webp" | "avif">("auto");
  const [maxW, setMaxW] = useState<number | string>(1920);
  const [maxH, setMaxH] = useState<number | string>(1080);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const totalSize = useMemo(() => queue.reduce((a, b) => a + (b.size || 0), 0), [queue]);

  const onFiles = useCallback(async (files: FileList) => {
    const items = await Promise.all(
      Array.from(files).map(async (file, idx) => {
        const url = URL.createObjectURL(file);
        return {
          id: `${Date.now()}-${idx}`,
          name: file.name,
          file,
          size: file.size,
          previewUrl: url,
        } as QueueItem;
      })
    );
    setQueue((q) => [...q, ...items]);
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const files = e.dataTransfer.files;
      if (files && files.length) onFiles(files);
    },
    [onFiles]
  );

  const onBrowse = useCallback(() => inputRef.current?.click(), []);
  const removeItem = useCallback((id: string) => setQueue((q) => q.filter((i) => i.id !== id)), []);
  const clearAll = useCallback(() => setQueue([]), []);

  const processAll = useCallback(async () => {
    if (!queue.length) return;
    setProcessing(true);
    setProgress(0);

    const zip = new JSZip();
    let done = 0;

    for (const item of queue) {
      try {
        const arrayBuffer = await readFile(item.file);
        const bitmap = await loadImageBitmap(arrayBuffer);

        const { blob, width, height, mime } = await compressImage({
          image: bitmap,
          maxW: Number(maxW) || undefined,
          maxH: Number(maxH) || undefined,
          quality: Math.min(Math.max(quality, 0.05), 1),
          type: format,
        });

        const ext = mime.split("/")[1];
        const base = item.name.replace(/\.[^.]+$/, "");
        const outName = `${base}_${width}x${height}.${ext}`;
        zip.file(outName, blob);
      } catch (err) {
        console.error("Failed to process", item.name, err);
      } finally {
        done += 1;
        setProgress(Math.round((done / queue.length) * 100));
      }
    }

    const zipBlob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `compressed_images_${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);

    setProcessing(false);
  }, [queue, quality, format, maxW, maxH]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="container py-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Layers className="w-7 h-7" />
          <div>
            <h1 className="text-2xl font-bold leading-tight">Image Compressor & Resizer</h1>
            <p className="text-sm opacity-80">100% client-side • No upload • Copyright-safe</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={() => setDark((d) => !d)} aria-label="Toggle theme">
            {dark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </Button>
        </div>
      </header>

      {/* Controls */}
      <section className="container grid md:grid-cols-5 gap-6">
        <Card className="md:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="w-5 h-5" /> Settings
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <label className="text-sm font-medium">Output format</label>
              <Select value={format} onValueChange={(v) => setFormat(v as any)}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Choose format" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto (JPEG)</SelectItem>
                  <SelectItem value="jpeg">JPEG</SelectItem>
                  <SelectItem value="png">PNG</SelectItem>
                  <SelectItem value="webp">WEBP</SelectItem>
                  <SelectItem value="avif">AVIF</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">Quality ({Math.round(quality * 100)}%)</label>
                <span className="text-xs opacity-70">Lower = smaller size</span>
              </div>
              <Slider
                value={[quality]}
                min={0.05}
                max={1}
                step={0.01}
                onValueChange={(v) => setQuality(v[0])}
                className="mt-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium">Max width (px)</label>
                <Input
                  type="number"
                  min={1}
                  placeholder="e.g., 1920"
                  value={maxW}
                  onChange={(e) => setMaxW(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-sm font-medium">Max height (px)</label>
                <Input
                  type="number"
                  min={1}
                  placeholder="e.g., 1080"
                  value={maxH}
                  onChange={(e) => setMaxH(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={processAll} disabled={!queue.length || processing}>
                <Zap className="w-4 h-4 mr-2" /> {processing ? "Processing..." : "Compress & Download ZIP"}
              </Button>
              <Button variant="secondary" onClick={clearAll} disabled={!queue.length || processing}>
                <Trash2 className="w-4 h-4 mr-2" /> Clear All
              </Button>
            </div>

            {processing && (
              <div>
                <div className="flex items-center justify-between text-sm mb-2">
                  <span>Batch progress</span>
                  <span>{progress}%</span>
                </div>
                <Progress value={progress} />
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ImageIcon className="w-5 h-5" /> Upload
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={onDrop}
              className="border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer hover:bg-muted/50"
              onClick={onBrowse}
            >
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => e.target.files && onFiles(e.target.files)}
              />
              <p className="text-sm opacity-80">Drag & drop images here, or click to browse</p>
              <p className="text-xs opacity-60 mt-1">
                JPG, PNG, WEBP, AVIF • Unlimited files • All processing in your browser
              </p>
            </div>

            <div className="mt-4 text-sm opacity-80">
              <div className="flex items-center justify-between">
                <span>Total files: {queue.length}</span>
                <span>Original size: {prettyBytes(totalSize)}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Queue */}
      <section className="container my-6">
        <div className="grid md:grid-cols-3 lg:grid-cols-4 gap-4">
          <AnimatePresence>
            {queue.map((item) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
              >
                <Card className="overflow-hidden">
                  <div className="aspect-video bg-muted flex items-center justify-center">
                    {item.previewUrl ? (
                      <img src={item.previewUrl} alt={item.name} className="object-contain w-full h-full" />
                    ) : (
                      <ImageIcon className="w-10 h-10 opacity-50" />
                    )}
                  </div>
                  <CardContent className="p-4">
                    <div className="text-sm font-medium truncate" title={item.name}>
                      {item.name}
                    </div>
                    <div className="text-xs opacity-70">{prettyBytes(item.size)}</div>
                    <div className="flex justify-end mt-2">
                      <Button size="sm" variant="ghost" onClick={() => removeItem(item.id)} disabled={processing}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </section>

      {/* Footer */}
      <footer className="container pb-10">
        <Card>
          <CardContent className="p-4 text-sm opacity-80 leading-relaxed">
            <p>
              <strong>SEO Tips:</strong> Add FAQs like “How to compress images online?”, “How to convert PNG to WebP?”
              and target long-tail keywords in Urdu/Hindi + English. Keep the tool free and super fast.
            </p>
            <p className="mt-2">Privacy: Your images never leave your device. Processing happens locally in your browser.</p>
          </CardContent>
        </Card>
      </footer>
    </div>
  );
}
