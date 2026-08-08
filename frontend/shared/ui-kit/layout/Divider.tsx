import React from "react";

interface DividerProps {
  style?: React.CSSProperties;
}

export function Divider({ style }: DividerProps) {
  return <hr className="op-divider" style={style} />;
}
