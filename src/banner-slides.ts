export type BannerSlide = {
  image: string
  imageKey?: string
  title: string
  buttonText: string
  link: string
  productId?: string
}

export const DEFAULT_BANNER_SLIDES: BannerSlide[] = [
  {
    image: '/front-main-image.png',
    title: 'Maheshwari Silk Cotton Sarees',
    buttonText: 'SHOP NOW',
    link: '/collections',
  },
  {
    image: '/front-main-image.png',
    title: 'Traditional Cotton Sarees',
    buttonText: 'SHOP NOW',
    link: '/collections',
  },
  {
    image: '/front-main-image.png',
    title: 'Festive Cotton Collections',
    buttonText: 'EXPLORE',
    link: '/collections',
  },
]
