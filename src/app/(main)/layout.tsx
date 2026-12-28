import Provider from '@/components/Provider'
import Calls from '@/components/Calls'
import Shell from '@/components/Shell'

export default function MainLayout({ children }: { children: React.ReactNode }) { return <Provider><Calls><Shell>{children}</Shell></Calls></Provider> }
