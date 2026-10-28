package main

import (
	"flag"
	"fmt"
	"os"

	"github.com/LCmaster/corsair-io/server/internal/version"
)

func main() {
	showVersion := flag.Bool("version", false, "print version information and exit")
	flag.Parse()

	if *showVersion {
		fmt.Printf("Corsair.io Server %s (commit: %s, protocol: v%d)\n",
			version.Version, version.Commit, version.ProtocolVersion)
		os.Exit(0)
	}

	fmt.Printf("Corsair.io Server starting (version: %s, protocol: v%d)...\n",
		version.Version, version.ProtocolVersion)
}
