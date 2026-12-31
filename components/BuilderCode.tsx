"use client";
import { useEffect, useState } from "react";
import { BUILDER_CODE, setPrefs } from "@/lib/settings";

/** Typing the builder's code on any page unlocks the skip buttons. No box to click. */
export default function BuilderCode() {
  const [on, setOn] = useState(0);
  useEffect(() => {
    let digits = "";
    const down = (e: KeyboardEvent) => {
      if (e.repeat || !/^\d$/.test(e.key)) return;
      digits = (digits + e.key).slice(-BUILDER_CODE.length);
      if (digits !== BUILDER_CODE) return;
      digits = "";
      setPrefs({ builder: true });
      setOn((n) => n + 1);
    };
    addEventListener("keydown", down, true);
    return () => removeEventListener("keydown", down, true);
  }, []);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(0), 2200);
    return () => clearTimeout(t);
  }, [on]);
  return on ? <p className="builder-on" role="status">Builder mode on</p> : null;
}
