package version

var (
	// Version is the semantic release or development version.
	Version = "dev"

	// Commit is the git commit hash set via -ldflags at build time.
	Commit = "none"

	// ProtocolVersion is the wire protocol version supported by this build.
	ProtocolVersion uint16 = 1
)
