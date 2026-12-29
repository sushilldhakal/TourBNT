"use client"

import { useEffect, useState, useMemo, type ComponentType } from "react"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { loadLibrary, type IconLibrary } from "@/lib/iconLibraries"

// The sets offered, in tab order; path is the library's name in lib/iconLibraries
const iconSets = [
    { prefix: "Fa", name: "Font Awesome", path: "fa" },
    { prefix: "Ai", name: "Ant Design Icons", path: "ai" },
    { prefix: "Fi", name: "Feather Icons", path: "fi" },
    { prefix: "Md", name: "Material Design Icons", path: "md" },
    { prefix: "Io", name: "Ionicons 4", path: "io" },
    { prefix: "Io5", name: "Ionicons 5", path: "io5" },
    { prefix: "Ri", name: "Remix Icons", path: "ri" },
    { prefix: "Ti", name: "Typicons", path: "ti" },
    { prefix: "Gi", name: "Game Icons", path: "gi" },
    { prefix: "Hi", name: "Heroicons", path: "hi" },
    { prefix: "Bi", name: "BoxIcons", path: "bi" },
    { prefix: "Lu", name: "Lucide Icons", path: "lu" },
]

type IconComponentType = ComponentType<{ size?: number }>

/** The icon components exported by an icon set module (it also exports non-component helpers). */
function iconsMatching(icons: object, searchTerm: string): Array<[string, IconComponentType]> {
    const term = searchTerm.toLowerCase()
    return Object.entries(icons as Record<string, unknown>).filter(
        (entry): entry is [string, IconComponentType] => typeof entry[1] === "function" && entry[0].toLowerCase().includes(term),
    )
}

interface AllIconsProps {
    onSelectIcon: (iconName: string) => void
}

export default function AllIcons({ onSelectIcon }: AllIconsProps) {
    const [searchTerm, setSearchTerm] = useState("")
    const [viewMode, setViewMode] = useState<"all" | "bySet">("all")
    // Filled as each set finishes downloading
    const [libraries, setLibraries] = useState<Record<string, IconLibrary>>({})
    useEffect(() => {
        let current = true
        iconSets.forEach(({ path }) => {
            loadLibrary(path)
                .then((library) => {
                    if (current && library) setLibraries((previous) => ({ ...previous, [path]: library }))
                })
                .catch(() => {}) // this set stays empty; the others still work
        })
        return () => { current = false }
    }, [])

    // Process icons for all sets or current set
    const getAllFilteredIcons = useMemo(() => {
        const allIcons: Array<{ iconName: string; fullIconName: string; IconComponent: IconComponentType; setName: string; setPath: string }> = []

        iconSets.forEach((set) => {
            iconsMatching(libraries[set.path] ?? {}, searchTerm).forEach(([iconName, IconComponent]) => {
                allIcons.push({
                    iconName,
                    fullIconName: `${set.path}/${iconName}`,
                    IconComponent,
                    setName: set.name,
                    setPath: set.path,
                })
            })
        })

        // Limit results for performance
        return allIcons.slice(0, 500)
    }, [searchTerm, libraries])

    const getFilteredIconsBySet = (setPrefix: string) => {
        const selectedIconSet = iconSets.find((set) => set.prefix === setPrefix)
        if (!selectedIconSet) return []

        return iconsMatching(libraries[selectedIconSet.path] ?? {}, searchTerm).map(([iconName, IconComponent]) => ({
            iconName,
            fullIconName: `${selectedIconSet.path}/${iconName}`,
            IconComponent,
            setName: selectedIconSet.name,
            setPath: selectedIconSet.path,
        }))
    }

    return (
        <div className="w-full">
            <div className="mb-4 space-y-3">
                <Input
                    type="text"
                    placeholder="Search icons across all sets..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full"
                />

                <Tabs value={viewMode} onValueChange={(value) => setViewMode(value as "all" | "bySet")}>
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="all">All Icons</TabsTrigger>
                        <TabsTrigger value="bySet">By Icon Set</TabsTrigger>
                    </TabsList>

                    <TabsContent value="all" className="mt-4">
                        <ScrollArea className="h-[500px] w-full rounded-md border p-4">
                            <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-10 gap-3">
                                {getAllFilteredIcons.map((icon) => (
                                    <Button
                                        key={icon.fullIconName}
                                        variant="outline"
                                        className="h-16 w-16 p-2 flex flex-col items-center justify-center gap-1 hover:bg-primary/10"
                                        onClick={() => onSelectIcon(icon.fullIconName)}
                                        title={icon.iconName}
                                    >
                                        <icon.IconComponent size={24} />
                                    </Button>
                                ))}
                            </div>
                            {getAllFilteredIcons.length === 0 && (
                                <div className="text-center py-8 text-muted-foreground">
                                    {Object.keys(libraries).length < iconSets.length ? "Loading icons…" : <>No icons found matching &quot;{searchTerm}&quot;</>}
                                </div>
                            )}
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="bySet" className="mt-4">
                        <Tabs defaultValue={iconSets[0].prefix} className="w-full">
                            <ScrollArea className="w-full whitespace-nowrap rounded-md border">
                                <TabsList className="inline-flex h-10 items-center justify-start rounded-none bg-transparent p-0">
                                    {iconSets.map((set) => (
                                        <TabsTrigger
                                            key={set.prefix}
                                            value={set.prefix}
                                            className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary"
                                        >
                                            {set.name}
                                            <Badge variant="secondary" className="ml-2">
                                                {getFilteredIconsBySet(set.prefix).length}
                                            </Badge>
                                        </TabsTrigger>
                                    ))}
                                </TabsList>
                            </ScrollArea>

                            {iconSets.map((set) => (
                                <TabsContent key={set.prefix} value={set.prefix} className="mt-4">
                                    <ScrollArea className="h-[500px] w-full rounded-md border p-4">
                                        <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-10 gap-3">
                                            {getFilteredIconsBySet(set.prefix).map((icon) => (
                                                <Button
                                                    key={icon.fullIconName}
                                                    variant="outline"
                                                    className="h-16 w-16 p-2 flex flex-col items-center justify-center gap-1 hover:bg-primary/10"
                                                    onClick={() => onSelectIcon(icon.fullIconName)}
                                                    title={icon.iconName}
                                                >
                                                    <icon.IconComponent size={24} />
                                                </Button>
                                            ))}
                                        </div>
                                        {getFilteredIconsBySet(set.prefix).length === 0 && (
                                            <div className="text-center py-8 text-muted-foreground">
                                                No icons found in {set.name} matching &quot;{searchTerm}&quot;
                                            </div>
                                        )}
                                    </ScrollArea>
                                </TabsContent>
                            ))}
                        </Tabs>
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    )
}
