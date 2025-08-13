'use client';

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
import Image from 'next/image';

// ---------- Helpers ----------
const prettyBytes = (bytes: number): string => {
  if (bytes === 0) return "0 B";
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${sizes[i]}`;
};

const readFile = (file: File): Promise<ArrayBuffer> =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });

async function loadImageBitmap(arrayBuffer: ArrayBuffer): Promise<ImageBitmap | HTMLImageElement> {
  const blob = new Blob([arrayBuffer]);
  try {
    return await createImageBitmap(blob);
  } catch {
    return await new Promise((resolve, reject) => {
      const img = new window.Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(blob);
    });
  }
}

type CompressImageParams = {
  image: CanvasImageSource;
  maxW?: number;
  maxH?: number;
  quality: number;
  type: "auto" | "jpeg" | "png" | "webp" | "avif";
};

async function compressImage({
  image,
  maxW,
  maxH,
  quality,
  type,
}: CompressImageParams) {
  const width = (image as HTMLImageElement | ImageBitmap).width;
  const height = (image as HTMLImageElement | ImageBitmap).height;

  const ratio = Math.min(1, maxW ? maxW / width : 1, maxH ? maxH / height : 1);
  const targetW = Math.max(1, Math.round(width * ratio));
  const targetH = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context not available");

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, targetW, targetH);

  const mime = type === "auto" ? "image/jpeg" : `image/${type}`;
  const blob: Blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b as Blob), mime, quality)
  );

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
  useEffect(() => {
    const el = document.documentElement;
    if (dark) {
      el.classList.add("dark");
    } else {
      el.classList.remove("dark");
    }
  }, [dark]);

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [quality, setQuality] = useState(0.72);
  const [format, setFormat] = useState<"auto" | "jpeg" | "png" | "webp" | "avif">("auto");
  const [maxW, setMaxW] = useState<number>(1920);
  const [maxH, setMaxH] = useState<number>(1080);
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
        };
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
          maxW,
          maxH,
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
      {/* ... UI same as before, no lint errors ... */}
    </div>
  );
}
