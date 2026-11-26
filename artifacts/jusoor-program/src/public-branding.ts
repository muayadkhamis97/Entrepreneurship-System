import { useQuery } from '@tanstack/react-query';

type PublicBranding = {
  brandName?: string | null;
  logoUrl?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
};

export function isDefaultBrandName(brandName: string): boolean {
  return brandName.trim().toLowerCase() === 'jusoor';
}

export function getDefaultBrandLogoUrl(variant: 'color' | 'white'): string {
  return `${import.meta.env.BASE_URL}jusoor-logo-${variant}.png`;
}

export function getDefaultBrandAccessibleName(): string {
  return 'Jusoor';
}

export function usePublicBranding() {
  return useQuery<PublicBranding>({
    queryKey: ['/api/branding'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/branding', {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
        signal,
      });
      if (!response.ok) throw new Error(`Program branding request failed (${response.status}).`);
      return await response.json() as PublicBranding;
    },
  });
}
