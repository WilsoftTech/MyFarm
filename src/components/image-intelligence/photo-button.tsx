"use client";
import { useState } from "react";
import { Button } from "../ui/button";

/** Asks the server for a 60-second private link only when the person chooses to open the photo. */
export function PhotoButton({ endpoint }: { endpoint: string }) {
  const [message, setMessage] = useState("");
  async function open() {
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ requestId: crypto.randomUUID() }) });
      if (!response.ok) throw new Error(String(response.status));
      const result: { url: string } = await response.json(); window.location.assign(result.url);
    } catch { setMessage("Could not open the photo. Connect and check your access."); }
  }
  return <div><Button type="button" variant="outline" onClick={() => void open()}>Open photo</Button>{message && <p role="status">{message}</p>}</div>;
}
