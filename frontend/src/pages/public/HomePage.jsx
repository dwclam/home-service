import { Hero } from '../../components/Hero'
import {
  WhyChooseNestify,
  Categories,
  FeaturedServices,
  HowItWorks,
  FaqSection,
  ProviderCallout,
} from '../../components/HomeSections'

export const HomePage = () => {
  return (
    <>
      <Hero />
      <WhyChooseNestify />
      <Categories />
      <FeaturedServices />
      <HowItWorks />
      <FaqSection />
      <ProviderCallout />
    </>
  )
}

export default HomePage
