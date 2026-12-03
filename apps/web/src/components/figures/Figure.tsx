import React from 'react';
import { FIGURES } from './registry.js';

export interface FigureProps extends React.SVGProps<SVGSVGElement> {
  id: string;
  size?: number | string;
  accent?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const Figure: React.FC<FigureProps> = ({
  id,
  size = 64,
  accent,
  className = '',
  style = {},
  ...rest
}) => {
  const entry = (FIGURES as any)[id];
  if (!entry) {
    return null;
  }

  const { Component, label } = entry;
  const widthVal = typeof size === 'number' ? `${size}px` : size;

  return (
    <Component
      role="img"
      aria-label={`Illustration: ${label}`}
      data-testid={`figure-${id}`}
      accent={accent}
      className={`shrink-0 ${className}`}
      style={{
        width: widthVal,
        height: 'auto',
        aspectRatio: '120 / 90',
        ...style,
      }}
      {...rest}
    />
  );
};
