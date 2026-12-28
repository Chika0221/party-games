import { withBase } from "party-kit/client";
import { uploadId } from "../../shared/media.mjs";

/** 大画面が読み込む場所 @param ref "upload:ID" か URL */
export function mediaSrc(ref: string) {
  const id = uploadId(ref);
  return id ? withBase(`/media/${id}`) : ref;
}
